// ── Where the playhead is on the sheet music ─────────────────────────────────
// Written music isn't spaced evenly in time: a bar of quick notes is wider than a
// bar with one long one. So the playhead goes by the notes: on each note as it
// sounds, and evenly from one to the next. Pure.

export interface Anchor { time: number; x: number }

/** One bar's anchors from its notes as drawn: each moment once (the leftmost note
 *  there), always onwards. `x` and `end` are the bar's own edges, in the same measure. */
export function barAnchors(notes: Anchor[], bar: { start: number; x: number }): Anchor[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time || a.x - b.x)
  const out: Anchor[] = []
  // a bar that starts with a rest: its first beat is just inside the bar line
  if (!sorted.length || sorted[0].time > bar.start + 0.03) out.push({ time: bar.start, x: Math.min(bar.x + 14, sorted[0]?.x ?? Infinity) })
  for (const a of sorted) {
    const last = out[out.length - 1]
    if (last && (a.time <= last.time + 0.004 || a.x <= last.x)) continue
    out.push({ time: a.time, x: a.x })
  }
  return out
}

/** The place at `time`, between the anchors it lies between; held at both ends */
export function glide(anchors: Anchor[], time: number): number {
  if (!anchors.length) return 0
  let lo = 0, hi = anchors.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (anchors[m].time <= time) lo = m + 1; else hi = m }
  if (lo === 0) return anchors[0].x
  if (lo === anchors.length) return anchors[lo - 1].x
  const a = anchors[lo - 1], b = anchors[lo]
  return a.x + (b.x - a.x) * ((time - a.time) / (b.time - a.time))
}
