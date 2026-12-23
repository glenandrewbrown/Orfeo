import { starsFor, Tally } from './stars'
import type { Expected, Outcome } from '../practice/matcher'

export function runStarsTest(): number {
  let passed = 0, failed = 0
  const ok = (what: string, good: boolean, got?: unknown) => {
    if (good) { passed++; console.log(`  ✓ ${what}`) }
    else { failed++; console.error(`  ✗ ${what}`, got ?? '') }
  }
  ok('nearly all right: three stars', starsFor(46, 4) === 3)
  ok('most right: two', starsFor(38, 12) === 2)
  ok('some right: one', starsFor(20, 30) === 1)
  ok('played at all: still one', starsFor(1, 40) === 1)
  ok('nobody played: none to give', starsFor(0, 50) === 0 && starsFor(0, 0) === 0)

  const E = (midi: number, time: number): Expected => ({ midi, time, hand: 'R', bar: 1 }) as Expected
  const hit = (midi: number, time: number): Outcome => ({ kind: 'hit', exp: E(midi, time), played: { midi, time }, offset: 0 })
  const miss = (midi: number, time: number): Outcome => ({ kind: 'missed', exp: E(midi, time) })
  const y = new Tally()
  const is = (right: number, missed: number) => { const c = y.count(); return c.right === right && c.missed === missed }
  y.take({ type: 'start', at: 0 })
  y.take({ type: 'outcome', o: hit(60, 1) }); y.take({ type: 'outcome', o: miss(62, 2) })
  y.take({ type: 'outcome', o: { kind: 'extra', played: { midi: 40, time: 2 }, bar: 1 } })
  ok('right and missed notes; a wrong one is neither', is(1, 1), y.count())
  y.take({ type: 'end', why: 'jump' }); y.take({ type: 'start', at: 1.5 })
  y.take({ type: 'outcome', o: hit(62, 2) }); y.take({ type: 'outcome', o: hit(64, 3) })
  ok('back a little and played after all: right', is(3, 0), y.count())
  y.take({ type: 'outcome', o: miss(62, 2) })
  ok('and it stays right', is(3, 0), y.count())
  y.take({ type: 'end', why: 'jump' }); y.take({ type: 'start', at: 0 })
  ok('the song over and back at its beginning: still counted', is(3, 0), y.count())
  y.take({ type: 'outcome', o: miss(60, 1) })
  ok('the first note of the next go: starts over', is(0, 1), y.count())
  y.take({ type: 'end', why: 'change' }); y.take({ type: 'start', at: 8 }); y.take({ type: 'outcome', o: hit(67, 9) })
  ok('other notes to play (another level or hand): starts over', is(1, 0), y.count())

  console.log(`stars: ${passed} passed, ${failed} failed`)
  return failed
}
