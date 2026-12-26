const {performance} = require('node:perf_hooks');

function bounded(playback, position) {
  return Math.max(0, Math.min(playback.item?.duration_ms || Infinity, position));
}

function positionAt({playback, at}, now = performance.now()) {
  const rate = playback.is_playing ? (playback.rate ?? 1) : 0;
  return bounded(playback, playback.progress_ms + Math.max(0, now - at) * rate);
}

// A Windows anchor is a media position at a particular wall-clock time.
// Between anchor changes use monotonic elapsed time, even if the PC clock moves.
function stabilize(sample, previous, now = performance.now()) {
  const last = previous?.playback;
  if (!sample || !last || sample.item.id !== last.item.id || now < previous.at) return sample;
  const delta = now - previous.at;
  const expected = positionAt(previous, now);
  const rate = sample.rate ?? 1;
  const anchor = sample.anchor;
  const old = last.anchor;
  const raw = anchor?.position ?? sample.progress_ms;
  const prior = old?.position ?? last.progress_ms;
  const sameStamp = anchor?.updatedAt != null && anchor.updatedAt === old?.updatedAt;
  const samePosition = raw === prior;
  const project = (position, extra) => ({...sample, progress_ms: bounded(sample, position), ...extra});

  if (!sample.is_playing) {
    // Some players change status a poll before they publish the pause point.
    return sameStamp && samePosition ? project(expected) : sample;
  }
  if (!last.is_playing) {
    // A retained pause timestamp includes the time spent paused, not played.
    if (sameStamp && samePosition) return project(last.progress_ms);
    if (anchor?.age > delta) return project(raw + anchor.transit * rate);
    return sample;
  }
  if (delta > 2000 && !sameStamp) return sample; // Re-anchor after a suspended process.

  if (anchor?.updatedAt != null && old?.updatedAt != null && anchor.updatedAt < old.updatedAt) {
    // A late report from before a seek must not undo it. If the wall clock
    // really changed, accept the next report in the new time domain.
    if (!last.late) return project(expected, {anchor:old, late:true});
  }

  if (samePosition) {
    // A repeated track may be published as a new zero anchor with identical metadata.
    if (anchor?.updatedAt != null && old?.updatedAt != null &&
        anchor.updatedAt - old.updatedAt > 1500 && !last.repeated) return sample;
    // A single live anchor can represent minutes of uninterrupted playback.
    // Re-publishing an unchanged position with newer times, on the other hand,
    // can mean buffering. Allow a whole-second tick before stopping prediction.
    const held = last.heldSince ?? previous.at;
    const repeated = last.repeated || !sameStamp;
    const stalled = repeated && (now - held) * rate > 1500;
    return project(expected, {heldSince:held, repeated, rate:stalled ? 0 : rate});
  }

  // A changed position with a retained timestamp must not inherit the age
  // of the previous anchor. Snap to seeks instead of slowly chasing them.
  if (sameStamp) return project(raw + anchor.transit * rate);
  if (anchor?.updatedAt == null && raw % 1000 === 0 && raw - prior === 1000) {
    // With no timestamp, the whole-second transition happened between polls.
    // Use the midpoint on first lock and keep a consistent phase thereafter.
    const window = delta * rate;
    if (expected >= raw && expected <= raw + window) return project(expected);
    return project(raw + window / 2);
  }
  return sample;
}

module.exports = { stabilize, positionAt };
