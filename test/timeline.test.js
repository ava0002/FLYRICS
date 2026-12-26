const {test} = require('node:test');
const assert = require('node:assert/strict');
const {frameAt, displayedLines} = require('../src/timeline');
const lines = [1000, 4000, 4010, 9500].map((timeMs, i) => ({timeMs, text:String(i)}));
function sample(progress_ms, rate = 1, playing = true) {
  return {at:100, playback:{progress_ms, rate, is_playing:playing, item:{duration_ms:10000}}};
}

test('Every millisecond across a normal track agrees with the reference timeline', () => {
  for (let position=0; position<=10000; position++) {
    const {index, deadline} = frameAt(sample(position), lines, 100);
    const expected = lines.filter(line=>line.timeMs <= position).length - 1;
    assert.equal(index, expected);
    const delta = lines[expected+1]?.timeMs - position;
    assert.equal(deadline, delta <= 1500 ? 100 + delta : null);
  }
});
test('Uses the current position on late lookup, repeat, pause and seek', () => {
  assert.equal(frameAt(sample(3990),lines,125).index, 2);
  assert.equal(frameAt(sample(9000),lines,100).index, 2);
  assert.equal(frameAt(sample(0),lines,100).index,-1);
  assert.equal(frameAt(sample(3999,1,false),lines,800).deadline,null);
  assert.equal(frameAt(sample(3999,1,false),lines,800).index,0);
  assert.equal(frameAt(sample(3999,0),lines,800).index,0);
  assert.equal(frameAt(sample(3999),lines,101).index,1);
  assert.equal(frameAt(sample(3000),lines,100).index,0);
});
test('Boundary scheduling scales with playback rate and ignores expired sources', () => {
  assert.equal(frameAt(sample(3000,2),lines,200).deadline,600);
  assert.equal(frameAt(sample(3800,0.5),lines,110).deadline,500);
  assert.equal(frameAt(sample(2000),lines,1500).deadline,null);
  assert.equal(frameAt(sample(0),[],100).deadline,null);
  assert.equal(frameAt(sample(0),lines,100,-100).deadline,1200);
  assert.equal(frameAt(sample(0),[{timeMs:0}],100,-100).index,-1);
});
test('Simultaneous cues choose the final entry without duplicating the next deadline', () => {
  const rows = [{timeMs:0,text:'one'}, {timeMs:0,text:'two'}, {timeMs:200,text:'three'}];
  const {index, deadline} = frameAt(sample(0),rows,100);
  assert.equal(index,1);
  assert.equal(deadline,300);
  assert.equal(displayedLines(rows,index).line,'two');
});
