const { positionAt } = require('./clock');

// Use the last cue at or before the player position, including after a backwards seek.
function locate(lines, position) {
  let low = 0, high = lines.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (lines[middle].timeMs <= position) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

function frameAt(sample, lines, now, correction = 0) {
  const { playback } = sample;
  const rate = playback.is_playing ? playback.rate ?? 1 : 0;
  const duration = playback.item.duration_ms || Infinity;
  const position = positionAt(sample, now) + correction;
  const index = locate(lines, Math.min(position, duration));
  const next = lines[index + 1]?.timeMs;
  // Avoid firing speculative cues if the player disconnects while a read is pending.
  const delay = rate > 0 && next <= duration ? (next - position) / rate : Infinity;
  const deadline = delay > 0 && now + delay <= sample.at + 1500 ? now + delay : null;
  return { index, deadline };
}

function displayedLines(lines, index) {
  const previous = lines[index - 1], current = lines[index], next = lines[index + 1];
  return {
    prev: previous && !previous.instrumental ? previous.text : '',
    line: current?.text || '',
    next: next && !next.instrumental ? next.text : '',
    instrumental: !!current?.instrumental
  };
}

module.exports = { frameAt, displayedLines };
