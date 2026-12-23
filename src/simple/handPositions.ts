import { handPlaces, midiOfWhite, whiteIndex } from '../utils/fingering'
import { suggestFingering } from '../practice/suggestFingering'

// ── Hand positions (simple view) ─────────────────────────────────────────────
// How beginners are taught: put your hand on five keys next to each other, one
// finger on each, and play from there; now and then the hand moves to five others.
// This finds those places for a whole song: as few moves as can be, and where one
// is needed, in a rest if there is one. A black key is played by the finger of the
// white key it stands in for (F sharp by F's finger, B flat by B's).
// Busy music (chords wider than five keys, running all over) doesn't work like
// that: there the fingers come from suggestFingering.ts and the places from them.
// Pure: no store, no app.

export interface HandNote { midi: number; time: number; duration: number; finger?: number }
export interface HandPosition {
  hand: 'L' | 'R'
  /** from its first note to the first note of the next place */
  from: number
  to: number
  /** the outer keys, white ones */
  low: number
  high: number
  /** the key under each finger, lowest key first */
  keys: { midi: number; finger: number }[]
}

const TOGETHER = 0.03
const KEYS = 5
/** a hand that would move more often than this (seconds, on average) isn't in five-finger places */
const RESTLESS = 1.1
const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12)
const fingerAt = (place: number, hand: 'L' | 'R') => (hand === 'R' ? place + 1 : KEYS - place)

interface Moment { notes: HandNote[]; time: number; low: number; high: number }
function momentsOf(notes: HandNote[]): Moment[] {
  const ns = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi)
  const out: Moment[] = []
  for (let i = 0; i < ns.length;) {
    let j = i
    while (j < ns.length && ns[j].time - ns[i].time < TOGETHER) j++
    const m = ns.slice(i, j)
    // a black key at the edge can stand in for the white key on either side of it:
    // counted inwards, so it asks for as little room as it can
    const low = Math.min(...m.map(n => whiteIndex(n.midi) + (isBlack(n.midi) ? 1 : 0)))
    const high = Math.max(...m.map(n => whiteIndex(n.midi)))
    out.push({ notes: m, time: ns[i].time, low: Math.min(low, high), high: Math.max(low, high) })
    i = j
  }
  return out
}

/** The fewest places that hold every moment, moving in rests where it can; null: some chord is too wide */
function split(ms: Moment[]): [number, number][] | null {
  const best = new Array<number>(ms.length + 1).fill(Infinity), cut = new Array<number>(ms.length + 1).fill(0)
  best[0] = 0
  const rest = ms.map((m, i) => (i ? Math.max(0, m.time - Math.max(...ms[i - 1].notes.map(n => n.time + n.duration))) : 0))
  for (let end = 1; end <= ms.length; end++) {
    let low = Infinity, high = -Infinity
    for (let start = end - 1; start >= 0; start--) {
      low = Math.min(low, ms[start].low); high = Math.max(high, ms[start].high)
      if (high - low >= KEYS) break
      const cost = best[start] + (start ? 1 - Math.min(0.5, rest[start]) : 0)
      if (cost < best[end]) { best[end] = cost; cut[end] = start }
    }
  }
  if (!Number.isFinite(best[ms.length])) return null
  const out: [number, number][] = []
  for (let end = ms.length; end > 0; end = cut[end]) out.unshift([cut[end], end])
  return out
}

/** The key under each finger at this place, black ones where the notes ask for them */
function keysAt(place: number, notes: HandNote[], hand: 'L' | 'R'): HandPosition['keys'] {
  const used = new Set(notes.map(n => n.midi))
  const keys = Array.from({ length: KEYS }, (_, i) => midiOfWhite(place + i))
  for (const b of [...used].filter(isBlack).sort((x, y) => x - y)) {
    const below = whiteIndex(b) - place, above = below + 1
    const free = (i: number) => i >= 0 && i < KEYS && !isBlack(keys[i]) && !used.has(keys[i])
    if (free(below)) keys[below] = b; else if (free(above)) keys[above] = b
  }
  return keys.map((midi, i) => ({ midi, finger: fingerAt(i, hand) }))
}

/** The finger for a key at this place: its own, or for a black key between two
 *  that are both in use, the longer finger beside it */
function fingerFor(midi: number, place: number, keys: HandPosition['keys'], hand: 'L' | 'R'): number {
  const own = keys.find(k => k.midi === midi)
  if (own) return own.finger
  const at = whiteIndex(midi) - place
  const beside = [at, at + 1].filter(i => i >= 0 && i < KEYS).map(i => fingerAt(i, hand))
  return beside.sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3))[0] ?? 3
}

/** One hand's places through the song. The notes get their fingers (one a person
 *  wrote stays as it is). */
export function handPositions(notes: HandNote[], hand: 'L' | 'R'): HandPosition[] {
  if (!notes.length) return []
  const ms = momentsOf(notes)
  const parts = split(ms)
  const playing = ms[ms.length - 1].time - ms[0].time
  if (!parts || (parts.length > 3 && playing / parts.length < RESTLESS)) return widePlaces(notes, hand)
  const out: HandPosition[] = []
  let before: number | null = null
  for (const [a, b] of parts) {
    const mine = ms.slice(a, b), ns = mine.flatMap(m => m.notes)
    const low = Math.min(...mine.map(m => m.low)), high = Math.max(...mine.map(m => m.high))
    // room to spare: as near as can be to where the hand was; at the start, the thumb on its first key
    const lowest = high - KEYS + 1
    const place: number = before === null ? (hand === 'R' ? low : lowest) : Math.max(lowest, Math.min(low, before))
    before = place
    const keys = keysAt(place, ns, hand)
    for (const n of ns) n.finger ??= fingerFor(n.midi, place, keys, hand)
    const last = out[out.length - 1]
    if (last) last.to = mine[0].time
    out.push({ hand, from: mine[0].time, to: Infinity, low: midiOfWhite(place), high: midiOfWhite(place + KEYS - 1), keys })
  }
  return out
}

function widePlaces(notes: HandNote[], hand: 'L' | 'R'): HandPosition[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time || a.midi - b.midi)
  const fingers = suggestFingering(sorted.map(n => ({ midi: n.midi, time: n.time, dur: n.duration, finger: n.finger })), hand, 'small')
  sorted.forEach((n, i) => { n.finger ??= fingers[i] })
  const places = handPlaces(sorted.map(n => ({ midi: n.midi, time: n.time, finger: n.finger, hand })))
  return places.map((p, i) => {
    const place = whiteIndex(p.low), to = places[i + 1]?.time ?? Infinity
    const ns = sorted.filter(n => n.time >= p.time - 1e-6 && n.time < to - 1e-6)
    return { hand, from: p.time, to, low: p.low, high: p.high, keys: keysAt(place, ns, hand) }
  })
}

/** The place the hand is in at `time`, and the one after it */
export function placeAt(places: HandPosition[], time: number): { now: HandPosition | null; next: HandPosition | null } {
  let lo = 0, hi = places.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (places[m].from <= time + 1e-6) lo = m + 1; else hi = m }
  // before the first note the hand is already waiting there
  return lo === 0 ? { now: places[0] ?? null, next: places[1] ?? null } : { now: places[lo - 1], next: places[lo] ?? null }
}
