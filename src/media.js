const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

let worker;
const pending = [];
function stop() {
  if (!worker) return;
  const child = worker;
  worker = null;
  child.kill();
  for (const request of pending.splice(0)) {
    clearTimeout(request.timer);
    request.reject(new Error('Windows media session unavailable'));
  }
}

function request(provider, action) {
  if (!['apple', 'spotify'].includes(provider) || !['read', 'previous', 'toggle', 'next'].includes(action)) {
    throw new Error('Invalid media command');
  }
  if (!worker) {
    const exe = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
    // Only bundled, static code is passed as the command. Player actions travel on stdin.
    const script = require('node:fs').readFileSync(path.join(__dirname, 'media.ps1'), 'utf8');
    const child = worker = spawn(exe, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    const fail = () => { if (worker === child) stop(); };
    child.on('error', fail).on('exit', fail);
    child.stdin.on('error', fail);
    child.stderr.resume();
    readline.createInterface({ input: child.stdout }).on('line', line => {
      if (child !== worker || !pending.length) return;
      const entry = pending.shift();
      clearTimeout(entry.timer);
      try {
        const data = JSON.parse(line);
        if (data.error) throw new Error(data.error);
        entry.resolve(data);
      } catch (error) {
        entry.reject(error);
      }
    });
  }
  return new Promise((resolve, reject) => {
    pending.push({ resolve, reject, timer: setTimeout(stop, 10000) });
    worker.stdin.write(provider + ' ' + action + '\n');
  });
}

function playback(data, provider = 'apple', receivedAt = Date.now()) {
  if (!data.title) return null;
  const {title, playing, updatedAt, sampled} = data;
  const duration = Number.isFinite(data.duration) && data.duration > 0 ? data.duration : 0;
  const position = Number.isFinite(data.position) ? Math.max(0, data.position) : 0;
  const rate = Number.isFinite(data.rate) && data.rate >= 0 ? data.rate : 1;
  const transit = Number.isFinite(sampled) ? Math.max(0, Math.min(500, receivedAt - sampled)) : 0;
  // The Windows timeline may legitimately be anchored at the beginning of a
  // song. Reject impossible ages instead of arbitrarily capping valid anchors.
  const age = Number.isFinite(updatedAt) && updatedAt > 0 ? sampled - updatedAt : NaN;
  const valid = age >= 0 && (duration ? position + age * rate <= duration + 1000 : age <= 30000);
  const elapsed = playing ? (valid ? age : 0) + transit : 0;
  let { artist, album } = data;
  if (!album && artist?.includes(' — ')) {
    const split = artist.lastIndexOf(' — ');
    album = artist.slice(split + 3);
    artist = artist.slice(0, split);
  }
  return {
    is_playing: playing,
    rate,
    anchor: {position, updatedAt: valid ? updatedAt : null, transit, age: valid ? age : 0},
    progress_ms: Math.min(duration || Infinity, position + elapsed * rate),
    item: {
      id: provider + ':' + JSON.stringify([title, artist, album, duration]),
      name: title,
      artists: [{ name: artist || '' }],
      album: { name: album || '' },
      duration_ms: duration || 0,
    },
  };
}

module.exports = { request, playback, stop };
