// ── A picture for every song (simple view) ───────────────────────────────────
// Someone who doesn't read yet finds a song by its picture. A recording's own
// cover comes first (SongPicture.tsx); every other song gets one of these: an
// animal or a thing on a colour. The pick is remembered, so adding songs never
// changes the picture of one that's already known. No thing comes twice while
// another is unused (two cats on two greens are the same cat to a small child),
// and no two songs look the same until every pair of thing and colour is taken.

export const THINGS = [
  'cat', 'rocket', 'fish', 'moon', 'cherry', 'sailboat', 'bird', 'star', 'snail', 'umbrella', 'rabbit', 'sun',
  'dog', 'bike', 'turtle', 'flower', 'ghost', 'icecream', 'squirrel', 'tree', 'crown', 'snowflake', 'car', 'cake',
] as const
export type Thing = typeof THINGS[number]

// Each colour with the ink that stands out on it
export const COLOURS = [
  { name: 'tomato', back: '#d9482f', ink: '#fff6e6' },
  { name: 'marigold', back: '#f3b13c', ink: '#2a1c33' },
  { name: 'sea', back: '#17736f', ink: '#fff6e6' },
  { name: 'pink', back: '#f08fb0', ink: '#2a1c33' },
  { name: 'violet', back: '#6a4bb8', ink: '#fff6e6' },
  { name: 'sky', back: '#74b7ea', ink: '#2a1c33' },
  { name: 'leaf', back: '#3f7d36', ink: '#fff6e6' },
] as const

const PAIRS = THINGS.length * COLOURS.length

export const pictureOf = (n: number): { thing: Thing; colour: typeof COLOURS[number] } => {
  const i = ((Math.trunc(n) % PAIRS) + PAIRS) % PAIRS
  // 24 and 7 share no factor, so counting both on together walks every pair
  // once, and neighbours differ in both thing and colour
  return { thing: THINGS[i % THINGS.length], colour: COLOURS[i % COLOURS.length] }
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The pictures of these songs: known ones kept, new ones given a free one.
 *  Returns the same object when nothing is new. */
export function assignPictures(keys: string[], known: Record<string, number>): Record<string, number> {
  const fresh = keys.filter(k => !Number.isInteger(known[k]))
  if (!fresh.length) return known
  const out = { ...known }
  const taken = new Set<number>()
  const uses = THINGS.map(() => 0)
  const take = (n: number) => { taken.add(n); uses[n % THINGS.length]++ }
  Object.values(known).forEach(take)
  for (const k of [...new Set(fresh)].sort()) {
    // from a place of its own, on to the first free picture of a thing used least
    const start = hash(k) % PAIRS
    const free = Array.from({ length: PAIRS }, (_, i) => (start + i) % PAIRS).filter(n => !taken.has(n))
    const least = Math.min(...free.map(n => uses[n % THINGS.length]))
    out[k] = free.find(n => uses[n % THINGS.length] === least) ?? start
    take(out[k])
  }
  return out
}
