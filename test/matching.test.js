const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lookup, rank, parseLrc, parseTtml, parseQQ } = require('../src/lyrics');

const song = {name:'Fixture Alpha', artists:[{name:'Fixture Singer'}], album:{name:'Studio'}, duration_ms:180000};
const exact = {trackName:song.name, artistName:song.artists[0].name, albumName:'Studio', duration:180};
const missing = () => new Response(null,{status:404});

test('Recording matching rejects variant albums and changed edits despite matching titles', () => {
  for (const changes of [{albumName:'Live at Fixture'}, {trackName:'Fixture Alpha - Radio Edit'}, {duration:186}]) {
    assert.equal(rank(song,{...exact,...changes}), -1);
  }
  assert(rank(song,exact) > rank(song,{...exact, albumName:'Compilation'}));
  assert(rank(song,exact) > rank(song,{...exact, duration:178.5}));
});

test('Enhanced LRC uses first word onset, applies offset once and keeps repeats distinct', () => {
  const rows = parseLrc('[offset: +90]\n[00:01.000]<00:01.400>A <00:01.6>B\n[00:04][00:10]<00:04>C\n[00:72.1]malformed');
  assert.deepEqual(rows,[{timeMs:1310,text:'A B'},{timeMs:3910,text:'C'},{timeMs:9910,text:'C'}]);
});

test('TTML supports word-only timing, clock starts and relative offsets within the line', () => {
  const rows = parseTtml('<tt:p><tt:span begin="00:00:07.125">C</tt:span></tt:p>' +
    '<p begin="00:00:03.00" end="00:00:04"><span begin="00:00:03.25">A</span></p>' +
    '<p begin="4s" dur="2s"><span begin="450ms">B</span></p>');
  assert.deepEqual(rows,[{timeMs:3250,text:'A'},{timeMs:4450,text:'B'},{timeMs:7125,text:'C'}]);
});

test('QQ preserves bracketed markers and uses first in-range word in chronological order', () => {
  const rows = parseQQ('[6000,1000]B(6100,800)\n[1000,3000][Music]\n[4000,1500]A(4500,250)',song);
  assert.deepEqual(rows,[{timeMs:1000,text:'[Music]',endMs:4000},{timeMs:4500,text:'A'},{timeMs:6100,text:'B'}]);
});

test('An exact release beats a faster alternate edition and metadata-free transcript', async t => {
  const response = t.mock.method(global,'fetch',async url => {
    if (url.includes('lrclib.net/api/get')) return Response.json({...exact, albumName:'Compilation', syncedLyrics:'[00:10]A'});
    if (url.includes('betterlyrics.org/getLyrics')) return Response.json({ttml:'<p begin="13s">Fixture Alpha</p>'});
    if (url.includes('lrclib.net/api/search')) {
      await new Promise(resolve => setImmediate(resolve));
      return Response.json([{...exact, syncedLyrics:'[00:04]A'}]);
    }
    return missing();
  });
  const result = await lookup(song,new AbortController().signal);
  assert.equal(result.lines[0].timeMs,4000);
  assert.equal(result.source,'LRCLIB');
  const calls = response.mock.callCount();
  await lookup(song,new AbortController().signal);
  assert.equal(response.mock.callCount(),calls);
});

test('Exact metadata avoids any fallback fetch and the cache distinguishes subsecond durations', async t => {
  const track = {...song,name:'Fixture Beta'};
  const fetch = t.mock.method(global,'fetch',async () => Response.json({...exact,trackName:track.name,syncedLyrics:'[00:01]A'}));
  for (const duration_ms of [180000,180320]) await lookup({...track,duration_ms},new AbortController().signal);
  assert.equal(fetch.mock.callCount(),2);
});

test('Reject unusable timestamps while retaining matching plain lyrics', async t => {
  const track = {...song,name:'Fixture Gamma'};
  t.mock.method(global,'fetch',async url => url.includes('lrclib.net') ?
    Response.json({...exact,trackName:track.name,syncedLyrics:'[03:02]end',plainLyrics:'Plain fixture'}) : missing());
  const result = await lookup(track,new AbortController().signal);
  assert.equal(result.kind,'plain');
  assert.equal(result.text,'Plain fixture');
});

test('Switching tracks abandons a pending candidate without caching it', async t => {
  const track = {...song,name:'Fixture Delta'};
  const controller = new AbortController();
  const fetch = t.mock.method(global,'fetch',async url => {
    if (url.includes('lrclib.net/api/get')) return Response.json({...exact,trackName:track.name,albumName:'Compilation',syncedLyrics:'[00:11]A'});
    setImmediate(() => controller.abort());
    return new Promise(() => {});
  });
  assert.equal(await lookup(track,controller.signal),undefined);
  fetch.mock.mockImplementation(async () => Response.json({...exact,trackName:track.name,syncedLyrics:'[00:01]A'}));
  assert.equal((await lookup(track,new AbortController().signal)).lines[0].timeMs,1000);
});
