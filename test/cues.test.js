const test = require('node:test');
const assert = require('node:assert/strict');
const {isMusicCue, prepareLines} = require('../src/cues');
const {parseLrc, parseTtml, parseQQ} = require('../src/lyrics');

test('Only standalone music annotations qualify', () => {
  for (const text of ['[Music]', 'Instrumental', '(Musical Interlude)', '♪ ♫', '🎵']) {
    assert(isMusicCue(text), text);
  }
  for (const text of ['Music', 'An instrumental example', 'interlude between acts', '文字 🎵', '']) {
    assert(!isMusicCue(text), text);
  }
});

test('No inferred icon in a long gap or a cue shorter than two seconds', () => {
  const lines = parseLrc('[00:00]A\n[00:20]🎵\n[00:21.999]B');
  assert.deepEqual(prepareLines(lines,30000).map(l=>l.text), ['A','B']);
  assert.deepEqual(prepareLines(parseLrc('[00:00][Music]\n[00:02]B'),5000).map(l=>l.text), ['🎵','B']);
});

test('A final marker requires a known duration and stops at track end', () => {
  const lines = parseLrc('[00:09]🎶');
  assert.deepEqual(prepareLines(lines,0), []);
  assert.deepEqual(prepareLines(lines,10999), []);
  assert.deepEqual(prepareLines(lines,11000).map(l=>l.text), ['🎵','']);
});

test('Short explicit ends take precedence over long gaps in all timed formats', () => {
  const sources = [
    parseLrc('[00:01]🎵\n[00:02.5]\n[00:12]B'),
    parseTtml('<p begin="1s" end="2.5s">[Music]</p>'),
    parseTtml('<p begin="1s" dur="1.5s">♪</p>'),
    parseTtml('<p begin="1000ms" dur="1500ms">♪</p>'),
    parseQQ('[1000,1500]🎵', {name:'Fixture'})
  ];
  for (const lines of sources) {
    assert.equal(lines[0].endMs,2500);
    assert(!prepareLines(lines,30000).some(l=>l.instrumental));
  }
});
