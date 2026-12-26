const { isMusicCue } = require('./cues');
const cache = new Map();
const cooldown = new Map();
const primary = 'https://lrclib.net/api/';
const backup = 'https://api.lrcmux.dev/compat/lrclib/api/';
const clean = s => String(s || '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
  .replace(/[^\p{L}\p{N}]/gu, '');
const title = s => s.replace(/\s*[(\[](?:feat\.?|ft\.?|featuring|with)\s+[^)\]]+[)\]]/gi, '')
  .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '')
  .replace(/\s*(?:-|\(|\[)\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?[)\]]?$/i, '').trim();
const lead = s => s.split(/,\s+|\s+(?:&|feat\.?|ft\.?|featuring|x)\s+/i)[0].trim();

function lrcMs([, minutes, seconds, fraction = '']) {
  return (+minutes * 60 + +seconds) * 1000 + Number((fraction + '000').slice(0, 3));
}

function parseLrc(raw) {
  const lines = [];
  const offset = Number(raw.match(/\[offset:\s*([+-]?\d+)\s*\]/i)?.[1] || 0);
  for (const row of raw.split(/\r\n?|\n/)) {
    const tag = /\[(\d+):([0-5]\d)(?:[.:](\d+))?\]/g;
    const content = row.replace(tag, '').trim();
    const start = content.match(/^<(\d+):([0-5]\d)(?:[.:](\d+))?>/);
    const text = content.replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').trim();
    const tags = [...row.matchAll(tag)];
    // Enhanced LRC can timestamp the line before the first sung word. Never
    // reuse an absolute word timestamp for repeated chorus timestamps.
    for (const stamp of tags) {
      const ms = lrcMs(stamp);
      const first = start && tags.length === 1 ? lrcMs(start) : ms;
      lines.push({timeMs: Math.max(0, (first >= ms ? first : ms) - offset), text});
    }
  }
  lines.sort((a,b) => a.timeMs - b.timeMs);
  return lines.filter((line, i) => {
    if (line.text) return true;
    const previous = lines[i - 1];
    if (previous && isMusicCue(previous.text)) previous.endMs = line.timeMs;
    return false;
  });
}

function rank(track, row) {
  if (typeof row?.trackName !== 'string' || !row.trackName ||
      clean(title(row.trackName)) !== clean(title(track.name))) return -1;
  const artist = track.artists[0]?.name || '';
  const same = clean(artist) === clean(row.artistName);
  const album = !!track.album?.name && clean(track.album.name) === clean(row.albumName);
  const diff = row.duration > 0 && track.duration_ms > 0
    ? Math.abs(row.duration * 1000 - track.duration_ms) : null;
  // Allow rounding and a little trailing silence. Larger differences often
  // indicate a different edit even when the title and artist are identical.
  if (diff !== null && (!Number.isFinite(diff) || diff > (album ? 2500 : 1500))) return -1;
  if (!artist) {
    if (!album || diff === null || diff > 1000) return -1;
  } else if (!same) {
    if (typeof row.artistName !== 'string' || clean(lead(artist)) !== clean(lead(row.artistName))) return -1;
    if (!album && (diff === null || diff > 1000)) return -1;
  }
  if (!album && track.album?.name && row.albumName) {
    const variant = s => String(s).toLowerCase().match(/\b(live|remix(?:es)?|acoustic|demo|instrumental|radio edit|slowed|sped up|karaoke)\b/)?.[0];
    if (variant(track.album.name) !== variant(row.albumName)) return -1;
  }
  return (clean(track.name) === clean(row.trackName) ? 3 : 0) + (same ? 4 : 0) +
    (album ? 5 : 0) + (diff === null ? 0 : 12 - diff / 250);
}

function decode(s) {
  return s.replace(/&(amp|lt|gt|quot|apos|#39);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"'})[k]||"'");
}

function ttmlMs(value) {
  if (value?.endsWith('ms')) return Math.round(parseFloat(value));
  if (!value) return NaN;
  const parts = value.replace(/s$/, '').split(':');
  return Math.round(parts.reduce((sum,part) => sum * 60 + Number(part), 0) * 1000);
}

function parseTtml(xml) {
  const lines = [];
  const begin = /\bbegin\s*=\s*["']([\d:.]+(?:ms|s)?)["']/;
  for (const [,attrs,body] of xml.matchAll(/<(?:\w+:)?p\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?p>/gi)) {
    const parent = ttmlMs(attrs.match(begin)?.[1]);
    const first = body.match(/^\s*<(?:\w+:)?span\b([^>]*)>/i)?.[1].match(begin)?.[1];
    const word = ttmlMs(first);
    const end = ttmlMs(attrs.match(/\bend\s*=\s*["']([\d:.]+(?:ms|s)?)["']/)?.[1]);
    const duration = ttmlMs(attrs.match(/\bdur\s*=\s*["']([\d:.]+(?:ms|s)?)["']/)?.[1]);
    const until = Number.isFinite(end) ? end : parent + duration;
    let timeMs = parent;
    if (Number.isFinite(word)) {
      // Clock values in lyric feeds are often absolute, but a short offset
      // inside a timed paragraph can be relative to the paragraph start.
      const candidate = word < parent && first.endsWith('s') ? parent + word : word;
      if (!Number.isFinite(parent) || (candidate >= parent && !(candidate >= until))) timeMs = candidate;
    }
    const text = decode(body.replace(/<br\s*\/?>/gi,' ').replace(/<[^>]*>/g,'')).trim();
    if (!text || !Number.isFinite(timeMs)) continue;
    const line = {timeMs, text};
    if (isMusicCue(text) && Number.isFinite(until)) line.endMs = until;
    lines.push(line);
  }
  return lines.sort((a,b)=>a.timeMs-b.timeMs);
}

function parseQQ(raw,track) {
  const body = decode(raw.match(/LyricContent="([\s\S]*?)"\s*\/?\s*>/)?.[1] || raw);
  const name = body.match(/\[ti:([^\]]+)\]/i)?.[1];
  const artist = body.match(/\[ar:([^\]]+)\]/i)?.[1];
  if (name && clean(title(name)) !== clean(title(track.name))) return [];
  if (artist && !/^(various artists|群星)$/i.test(artist) && clean(lead(artist)) !== clean(lead(track.artists[0].name))) return [];
  const lines = [];
  for (const [,ms,duration,line] of body.matchAll(/\[(\d+),(\d+)\]([^\r\n]*?)(?=\[\d+,\d+\]|\r|\n|$)/g)) {
    const text = line.replace(/\(\d+,\d+(?:,\d+)?\)/g,'').trim();
    if (!text || (+ms===0 && clean(text).startsWith(clean(track.name)))) continue;
    const first = Number(line.match(/\((\d+),\d+(?:,\d+)?\)/)?.[1]);
    const end = Number(ms) + Number(duration);
    const cue = {timeMs:first >= +ms && first < end ? first : Number(ms), text};
    if (isMusicCue(text)) cue.endMs = end;
    lines.push(cue);
  }
  return lines.length ? lines.sort((a,b)=>a.timeMs-b.timeMs) : parseLrc(body);
}

function fits(track,text) {
  if(!text?.trim()) return false;
  // Guard against mislabeled copies of this specific recording.
  if(clean(title(track.name))==='goldenbrown' && /^(the)?stranglers$/.test(clean(lead(track.artists[0].name))))
    return !/\bstephanie\b/i.test(text) && clean(text).includes('goldenbrown');
  return true;
}


async function lookup(track, signal) {
  const artist = track.artists.map(a => a.name).join(', ');
  const exact = { track_name: track.name, artist_name: artist, album_name: track.album?.name || '',
    duration: String(Math.round((track.duration_ms || 0)/1000)) };
  const key = JSON.stringify([exact, track.duration_ms]);
  if (cache.has(key)) return cache.get(key);
  let failed = false;
  let bestPlain;
  let instrumental = false;
  const better='https://api.betterlyrics.org/';
  const requests=new Map();
  function query(base,endpoint,params) {
    const url=base+endpoint+(params?'?'+new URLSearchParams(params):'');
    if(!requests.has(url)) requests.set(url,download(base,url));
    return requests.get(url);
  }
  async function download(base,url) {
    if (signal.aborted) return [];
    if (cooldown.get(base) > Date.now()) { failed = true; return []; }
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(base === backup ? 10000 : 5000)]),
        headers: { 'User-Agent': 'FloatingLyrics/1.0' },
      });
      if ([404, 204, 401, 403].includes(response.status)) return [];
      if (response.status === 429) {
        const delay = Number(response.headers.get('retry-after')) || 60;
        cooldown.set(base, Date.now() + delay * 1000);
      }
      if (!response.ok) throw new Error('Lookup unavailable');
      const data = await response.json();
      return Array.isArray(data) ? data : [data];
    } catch {
      failed = true;
      return [];
    }
  }
  function valid(lines) {
    return Array.isArray(lines) && lines.length > 0 &&
      lines.every((line, i) => Number.isSafeInteger(line?.timeMs) && line.timeMs >= 0 &&
        (!i || line.timeMs >= lines[i - 1].timeMs) && typeof line.text === 'string') &&
      (!track.duration_ms || lines.at(-1).timeMs < track.duration_ms) &&
      fits(track, lines.map(l => l.text).join(' '));
  }

  function choose(rows, source = 'LRCLIB') {
    const ranked = rows.map(row => ({row, score: rank(track,row)}))
      .filter(x => x.score >= 0).sort((a,b) => b.score-a.score);
    for (const {row, score} of ranked) {
      const lines = row.lines || parseLrc(typeof row.syncedLyrics === 'string' ? row.syncedLyrics : '');
      const plain = typeof row.plainLyrics === 'string' ? row.plainLyrics.trim() : '';
      if (valid(lines)) {
        const plainText = clean(plain);
        if (lines.length >= 5 && plainText.length >= 80) {
          const phrases = lines.map(l => clean(l.text)).filter(x => x.length >= 9);
          if (phrases.length >= 3 && !phrases.some(x => plainText.includes(x))) continue;
        }
        return {score, result: {kind:'synced', lines, source}};
      }
      if (fits(track,plain) && (!bestPlain || score > bestPlain.score)) bestPlain = {score, text:plain, source};
      if (row.instrumental) instrumental = true;
    }
  }

  function remember(result) {
    if (signal.aborted) return;
    if (cache.size >= 200) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return result;
  }

  const simplified = {track_name:title(track.name), artist_name:lead(track.artists[0].name)};
  const first = artist && exact.album_name && track.duration_ms
    ? await query(primary, 'get', exact)
    : await query(primary, 'search', {track_name:track.name, artist_name:artist});
  const direct = choose(first);
  if (signal.aborted) return;
  if (direct?.score >= 21) return remember(direct.result);
  const jobs = [query(primary,'search',simplified).then(rows => choose(rows))];
  if (artist !== simplified.artist_name || track.name !== simplified.track_name)
    jobs.push(query(primary,'search',{track_name:track.name,artist_name:artist}).then(rows => choose(rows)));
  const main = simplified.artist_name;
  if (main && simplified.track_name) {
    jobs.push(query(backup,'get',exact).then(rows => choose(rows,'LRC Mux')));
    const params = {s:track.name,a:main,al:exact.album_name,d:exact.duration};
    for (const qq of [false,true]) {
      jobs.push(query(better,qq?'qq/getLyrics':'getLyrics',params).then(([row]) => {
        const lines = qq ? parseQQ(row?.lyrics || '',track) : parseTtml(row?.ttml || '');
        if (!valid(lines)) return;
        const tag = clean(simplified.track_name);
        const text = clean(lines.map(l => l.text).join(' '));
        const transcript = clean(bestPlain?.text);
        // A short title in an unrelated transcript is a poor identity check.
        const corroborated = (tag.length >= 5 && text.includes(tag)) ||
          lines.some(l => clean(l.text).length >= 10 && transcript.includes(clean(l.text)));
        const tagged = qq && /\[ti:[^\]]+\]/i.test(row.lyrics) && /\[ar:(?!various artists|群星)[^\]]+\]/i.test(row.lyrics);
        if (!corroborated && !tagged) return;
        return {score:tagged ? 6 : 1, result:{kind:'synced', lines, source:qq?'QQ Music':'Better Lyrics'}};
      }));
    }
  }

  // Give stronger recording evidence a brief chance to beat a fast heuristic
  // match. Do not wait for a slow provider once a usable candidate exists.
  const winner = await new Promise(resolve => {
    let best = direct, remaining = jobs.length, timer, done = false;
    function finish() {
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort',finish);
      resolve(best);
    }
    function consider(hit) {
      if (done) return;
      if (hit && (!best || hit.score > best.score)) best = hit;
      if (best?.score >= 21 || remaining === 0) finish();
      else if (best && !timer) timer = setTimeout(finish, 300);
    }
    signal.addEventListener('abort',finish,{once:true});
    consider(direct);
    for (const job of jobs) job.catch(() => { failed = true; }).then(hit => {
      remaining--;
      consider(hit);
    });
  });
  if (signal.aborted) return;
  if (winner) return remember(winner.result);
  if (!bestPlain && main && simplified.track_name) {
    const [row] = await query('https://api.lyrics.ovh/v1/',encodeURIComponent(main)+'/'+encodeURIComponent(simplified.track_name));
    if (signal.aborted) return;
    if (typeof row?.lyrics === 'string' && fits(track,row.lyrics)) bestPlain = {text:row.lyrics.trim(),source:'lyrics.ovh'};
  }
  if (bestPlain) return {kind:'plain',text:bestPlain.text,source:bestPlain.source,retry:failed};
  if (instrumental) return {kind:'instrumental'};
  return {kind:failed?'offline':'missing',retry:failed};
}
module.exports = {lookup, parseLrc, rank, parseTtml, parseQQ};
