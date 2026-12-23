import type { TakeEvent } from '../practice/listen'

// ── Stars at the end of a song ───────────────────────────────────────────────

/** For playing along at all one, for most of the notes two, for nearly all of them
 *  three. Wrong notes never take one away. */
export function starsFor(right: number, missed: number): 0 | 1 | 2 | 3 {
  if (!right) return 0
  const share = right / (right + missed)
  return share >= 0.9 ? 3 : share >= 0.7 ? 2 : 1
}

/** What was played since the song last started from its beginning. Practice mode
 *  begins a new take with each pause and each jump; for a beginner they are all one
 *  go at the song. A note counts once: played right at any time, it's right. */
export class Tally {
  private right = new Set<string>()
  private missed = new Set<string>()
  private over = false

  take(e: TakeEvent): void {
    // the counting starts over with the first note after it, so the end of a song
    // (back at its beginning at once) still has its stars
    if (e.type === 'end') { if (e.why === 'change' || e.why === 'leave') this.over = true; return }
    if (e.type === 'start') { if (e.at < 0.05) this.over = true; return }
    if (e.o.kind === 'extra') return
    if (this.over) { this.right.clear(); this.missed.clear(); this.over = false }
    const note = `${e.o.exp.midi} ${e.o.exp.time}`
    if (e.o.kind === 'hit') { this.right.add(note); this.missed.delete(note) }
    else if (!this.right.has(note)) this.missed.add(note)
  }

  count(): { right: number; missed: number } { return { right: this.right.size, missed: this.missed.size } }
}
