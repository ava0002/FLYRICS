const test = require('node:test');
const assert = require('node:assert/strict');
const {playback} = require('../src/media');
const {positionAt, stabilize} = require('../src/clock');

const base = 1700000000000;
function player() {
  let prior;
  return (at, position, data = {}) => {
    const raw = {title:'Synthetic', playing:true, duration:120000, position,
      sampled:base + at, updatedAt:base + at, ...data};
    const sample = playback(raw, 'spotify', base + at);
    prior = {playback:stabilize(sample, prior, at), at};
    return prior;
  };
}

test('Media anchor age and IPC time are projected exactly once at playback rate', () => {
  const read = player();
  const first = read(800, 3000, {rate:1.5, sampled:base + 780, updatedAt:base + 500});
  assert.equal(first.playback.progress_ms, 3450);
  assert.equal(positionAt(first, 900), 3600);
  assert.equal(positionAt(first, 700), 3450);
  const second = read(950, 3000, {rate:1.5, updatedAt:base + 500});
  assert.equal(second.playback.progress_ms, 3675);
});

test('Stale, missing or future wall timestamps cannot fling progress past the song', () => {
  for (const updatedAt of [base - 500000, base + 50, null, NaN]) {
    assert.equal(player()(0, 7300, {updatedAt}).playback.progress_ms, 7300);
  }
  assert.equal(positionAt(player()(0,119890), 500), 120000);
  assert.equal(player()(0, -1000).playback.progress_ms, 0);
});

test('Long valid anchors continue across a wall-clock jump and scheduler suspension', () => {
  const read = player();
  const anchor = {updatedAt:base};
  assert.equal(read(45000, 1000, anchor).playback.progress_ms, 46000);
  assert.equal(read(45150, 1000, {...anchor,sampled:base+50150}).playback.progress_ms, 46150);
  assert.equal(read(90000, 1000, anchor).playback.progress_ms, 91000);
});

test('Pause, repeated paused samples, resume and a seek while paused', () => {
  const read = player();
  const anchor = {updatedAt:base};
  read(0, 5000, anchor);
  const pause = read(750, 5000, {...anchor,playing:false});
  assert.equal(positionAt(pause, 20000), 5750);
  assert.equal(read(20000, 5000, {...anchor,playing:false}).playback.progress_ms,5750);
  assert.equal(read(20100, 5000, anchor).playback.progress_ms,5750);
  assert.equal(read(20250, 5000, anchor).playback.progress_ms,5900);
  assert.equal(read(20400, 7900, {playing:false}).playback.progress_ms,7900);
  assert.equal(read(20550, 7900, {updatedAt:base + 20400}).playback.progress_ms,7900);
});

test('Sub-second seeks are applied on the first changed anchor, including a reused timestamp', () => {
  const read = player();
  read(0, 4000);
  assert.equal(read(150, 4750).playback.progress_ms, 4750);
  assert.equal(read(300, 4140).playback.progress_ms, 4140);
  assert.equal(read(450, 6950, {updatedAt:base+300}).playback.progress_ms, 6950);
  assert.equal(read(600, 110, {title:'New track'}).playback.progress_ms, 110);
});

test('Whole-second player clock locks within half a poll and stays monotonic', () => {
  const read = player();
  let last = 0;
  for (let at=0; at<60000; at+=150) {
    const actual = at + 380;
    const rounded = Math.floor(actual/1000)*1000;
    const {progress_ms} = read(at, rounded, {updatedAt:null}).playback;
    assert(progress_ms >= last);
    if (actual>=1000) assert(Math.abs(actual-progress_ms)<=75);
    last = progress_ms;
  }
});

test('Fresh stamps holding the same position stop prediction until playback moves again', () => {
  const read = player();
  read(0,1000);
  for (let at=150;at<=1500;at+=150) read(at,1000);
  const stalled = read(1650,1000);
  assert.equal(stalled.playback.rate,0);
  assert.equal(positionAt(stalled,2300), stalled.playback.progress_ms);
  const resumed = read(1800,1325);
  assert.equal(positionAt(resumed,1900),1425);
});

test('A reordered report cannot undo a seek and a repeated track can restart at zero', () => {
  const read = player();
  read(0,3000);
  read(150,37000);
  assert.equal(read(300,3090,{updatedAt:base+90}).playback.progress_ms,37150);
  assert.equal(read(450,37300).playback.progress_ms,37300);
  const repeat = player();
  repeat(0,0);
  for (let at=150; at<9000; at+=150) repeat(at,0,{updatedAt:base});
  assert.equal(repeat(9000,0).playback.progress_ms,0);
});
