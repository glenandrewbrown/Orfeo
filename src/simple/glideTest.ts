import { barAnchors, glide } from './glide'

export function runGlideTest(): number {
  let failed = 0, passed = 0
  const ok = (what: string, good: boolean, got?: unknown) => {
    if (good) { passed++; console.log(`  ✓ ${what}`) }
    else { failed++; console.error(`  ✗ ${what}`, got ?? '') }
  }
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

  const bar = barAnchors([{ time: 1, x: 120 }, { time: 1, x: 126 }, { time: 0, x: 40 }, { time: 1.5, x: 180 }], { start: 0, x: 20 })
  ok('each moment once, the leftmost note there', same(bar, [{ time: 0, x: 40 }, { time: 1, x: 120 }, { time: 1.5, x: 180 }]), bar)
  ok('on a note as it sounds', glide(bar, 1) === 120)
  ok('halfway in time, halfway along', glide(bar, 0.5) === 80 && glide(bar, 1.25) === 150)
  ok('held before the first and after the last', glide(bar, -3) === 40 && glide(bar, 9) === 180)
  const rest = barAnchors([{ time: 3, x: 300 }], { start: 2, x: 200 })
  ok('a rest first: from just inside the bar', same(rest, [{ time: 2, x: 214 }, { time: 3, x: 300 }]), rest)
  ok('an empty bar still has its start', same(barAnchors([], { start: 4, x: 400 }), [{ time: 4, x: 414 }]))
  const crossed = barAnchors([{ time: 0, x: 50 }, { time: 0.5, x: 49 }, { time: 1, x: 90 }], { start: 0, x: 20 })
  ok('never backwards', crossed.every((a, i) => !i || a.x > crossed[i - 1].x), crossed)
  ok('no music, no place', glide([], 3) === 0)
  console.log(`glide: ${passed} passed, ${failed} failed`)
  return failed
}
