// Breaks text into lines at word boundaries so that line N holds at most
// lineLimits[N] characters. Lines past the end of lineLimits reuse its last
// limit. A single word longer than its line's limit is kept whole on a line of
// its own rather than cut, so names, emails and numbers are never split.
export function splitTextIntoLines(text, lineLimits) {
  const limits = lineLimits?.length ? lineLimits : [Infinity];
  const limitFor = (lineIndex) =>
    limits[Math.min(lineIndex, limits.length - 1)];
  const lines = [];
  for (const paragraph of String(text ?? "").split("\n")) {
    let current = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word;
      if (current && next.length > limitFor(lines.length)) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    lines.push(current);
  }
  return lines;
}
