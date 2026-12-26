const MIN_CUE_MS = 2000;

// Only standalone annotations count. Ordinary lyrics can contain these words.
function isMusicCue(text) {
  const value = text.trim();
  return /^(?:[♪♫🎵🎶]\uFE0F?\s*)+$/u.test(value) ||
    /^(?:instrumental|musical interlude|interlude)$/i.test(value) ||
    /^[[(]\s*(?:music|instrumental(?: break)?|(?:musical )?interlude)\s*[\])]$/i.test(value);
}

function prepareLines(lines, durationMs) {
  const display = [];
  for (const [i, line] of lines.entries()) {
    if (!isMusicCue(line.text)) {
      display.push(line);
      continue;
    }
    // Respect explicit ends even if the next vocal starts much later.
    const next = lines[i + 1]?.timeMs ?? Infinity;
    const end = Math.min(next, line.endMs ?? Infinity, durationMs > 0 ? durationMs : Infinity);
    if (!Number.isFinite(end) || end - line.timeMs < MIN_CUE_MS) continue;
    display.push({timeMs: line.timeMs, text: '🎵', instrumental: true});
    if (end < next || !lines[i + 1]) display.push({timeMs: end, text: ''});
  }
  return display;
}

module.exports = {isMusicCue, prepareLines};
