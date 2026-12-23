import { handPositions, placeAt, type HandNote } from './handPositions'

const tune = (keys: number[], step = 0.5): HandNote[] => keys.map((midi, i) => ({ midi, time: i * step, duration: step * 0.95 }))

export function runHandPositionsTest(): number {
  console.group('[handPositions] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const eq = (a: unknown, b: unknown, m: string) => check(JSON.stringify(a) === JSON.stringify(b), `${m} — ${JSON.stringify(a)}`)

  // Ode to Joy: C position throughout, one finger per key
  const ode = tune([64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62])
  const r = handPositions(ode, 'R')
  eq([r.length, r[0].low, r[0].high], [1, 60, 67], 'a tune on five keys: one place')
  eq(ode.map(n => n.finger).join(''), '334554321123322', 'its fingers')
  // the same in the left hand: 5 on the lowest
  const left = tune([48, 50, 52, 53, 55])
  eq([handPositions(left, 'L')[0].low, left.map(n => n.finger).join('')], [48, '54321'], 'the left hand counts the other way')

  // Twinkle needs six keys: two places, and it knows what's coming
  const twinkle = tune([60, 60, 67, 67, 69, 69, 67, 65, 65, 64, 64, 62, 62, 60])
  const t = handPositions(twinkle, 'R')
  check(t.length <= 3 && t.every(p => p.keys.length === 5), `Twinkle: few moves — ${t.length}`)
  check(twinkle.every(n => { const p = placeAt(t, n.time).now!; return n.midi >= p.low && n.midi <= p.high }), 'every note under the hand')
  check(placeAt(t, 0).next === t[1] && placeAt(t, -1).now === t[0], 'before the first note the hand waits there; the next place is known')
  check(t.every((p, i) => (t[i + 1] ? p.to === t[i + 1].from : p.to === Infinity)), 'one place follows the other')

  // the hand moves in the rest, not in the middle of a run
  const rest: HandNote[] = [...tune([60, 62, 64, 62]), ...tune([64, 65, 67, 69, 71], 0.5).map(n => ({ ...n, time: n.time + 4 }))]
  const m = handPositions(rest, 'R')
  eq([m.length, m[1].from], [2, 4], 'the move is in the rest')

  // black keys: F sharp by F's finger, B flat by B's
  const d = tune([62, 64, 66, 67, 69]); const dp = handPositions(d, 'R')
  eq([d.map(n => n.finger).join(''), dp[0].keys.map(k => k.midi)], ['12345', [62, 64, 66, 67, 69]], 'D major')
  const f = tune([65, 67, 69, 70, 72]); handPositions(f, 'R')
  eq(f.map(n => n.finger).join(''), '12345', 'F major, with B flat')
  const g = tune([60, 65, 66, 67]); handPositions(g, 'R')
  check(new Set(g.slice(1).map(n => n.finger)).size >= 2 && g.every(n => n.finger! >= 1 && n.finger! <= 5), `F, F sharp and G together — ${g.map(n => n.finger).join('')}`)

  // a finger somebody wrote stays
  const own = tune([60, 62, 64]); own[1].finger = 3; handPositions(own, 'R')
  eq(own.map(n => n.finger).join(''), '133', 'a written finger is kept')

  // chords wider than five keys: fingers and places still
  const wide: HandNote[] = [48, 60, 50, 62].map((midi, i) => ({ midi, time: Math.floor(i / 2), duration: 0.9 }))
  const w = handPositions(wide, 'L')
  check(w.length >= 1 && wide.every(n => n.finger! >= 1 && n.finger! <= 5), 'octaves have fingers')
  // a busy piece goes over to the full fingering
  const busy = tune(Array.from({ length: 200 }, (_, i) => 48 + (i * 7) % 36), 0.15)
  check(handPositions(busy, 'R').length > 0 && busy.every(n => n.finger), 'a busy piece too')
  eq(handPositions([], 'R'), [], 'no notes, no places')
  eq(placeAt([], 3), { now: null, next: null }, 'nowhere')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
