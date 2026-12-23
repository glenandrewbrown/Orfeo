import { PART_SCALE, StemPlayer, type Part } from './stemPlayer'

const RATE = 44100
const BLOCK = 128

/** A click (a short burst) every half second, over a steady tone */
function clicks(seconds: number, tone: number, loud = 0.2): Part {
  const n = Math.round(seconds * RATE), w = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const since = i % (RATE / 2)
    const burst = since < 300 ? Math.sin(since * 0.9) * Math.exp(-since / 80) : 0
    w[i] = Math.round((loud * Math.sin(2 * Math.PI * tone * i / RATE) + 0.7 * burst) * PART_SCALE)
  }
  return { l: w, r: w }
}
function run(p: StemPlayer, seconds: number, from = 0): Float32Array {
  const blocks = Math.round(seconds * RATE / BLOCK), out = new Float32Array(blocks * BLOCK), r = new Float32Array(BLOCK)
  for (let b = 0; b < blocks; b++) p.render(out.subarray(b * BLOCK, (b + 1) * BLOCK), r, from + b * BLOCK / RATE)
  return out
}
/** Where the loud bursts start (seconds) */
function onsets(w: Float32Array): number[] {
  const out: number[] = []
  let quiet = RATE
  for (let i = 0; i < w.length; i++) {
    if (Math.abs(w[i]) > 0.45) { if (quiet > RATE / 10) out.push(i / RATE); quiet = 0 } else quiet++
  }
  return out
}
/** How often the wave crosses zero upwards, per second */
const pitch = (w: Float32Array) => { let n = 0; for (let i = 1; i < w.length; i++) if (w[i - 1] < 0 && w[i] >= 0) n++; return n / (w.length / RATE) }

export function runStemPlayerTest(): number {
  console.group('[stemPlayer] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // ── the song's own speed: the recording itself ──
  const part = clicks(8, 220)
  const p = new StemPlayer(RATE)
  p.load([part], [1], null)
  check(run(p, 0.1).every(v => v === 0) && !p.playing, 'silent until it is played')
  p.play({ when: 0, from: 1, ratio: 1 })
  const plain = run(p, 2)
  const skip = Math.round(0.02 * RATE)
  let worst = 0
  for (let i = skip; i < plain.length; i++) worst = Math.max(worst, Math.abs(plain[i] - part.l[RATE + i] / PART_SCALE))
  check(worst < 1e-4, `at full speed every sample is the recording's own — off by ${worst}`)
  check(Math.abs(p.position() - 3) < 0.003, `it knows where it is — ${p.position()}`)

  // ── slower: every beat where it belongs, the pitch as it was ──
  for (const ratio of [0.5, 0.75, 1.25]) {
    const s = new StemPlayer(RATE)
    s.load([clicks(8, 220)], [1], null)
    s.play({ when: 0, from: 0.25, ratio })
    const out = run(s, 6 * Math.min(1, 1 / ratio))
    const found = onsets(out), wanted = Array.from({ length: 40 }, (_, k) => (0.5 * (k + 1) - 0.25) / ratio).filter(t => t < out.length / RATE - 0.05)
    const off = wanted.map(t => Math.min(...found.map(f => Math.abs(f - t))))
    check(Math.max(...off) < 0.016, `at ${ratio}: every beat within 16 ms — worst ${(Math.max(...off) * 1000).toFixed(1)} ms`)
    const tone = new StemPlayer(RATE)
    const steady = clicks(8, 220); for (let i = 0; i < steady.l.length; i++) steady.l[i] = Math.round(0.4 * Math.sin(2 * Math.PI * 220 * i / RATE) * PART_SCALE)
    tone.load([steady], [1], null)
    tone.play({ when: 0, from: 1, ratio })
    const hz = pitch(run(tone, 3).subarray(RATE / 2))
    check(Math.abs(hz - 220) < 3, `at ${ratio}: the same pitch — ${hz.toFixed(1)} Hz`)
  }

  // ── parts stay together, and switching one changes nothing else ──
  const both = (gains: number[]) => { const s = new StemPlayer(RATE); s.load([clicks(6, 220), clicks(6, 330, 0.3)], gains, null); s.play({ when: 0, from: 0, ratio: 0.75 }); return run(s, 4) }
  const all = both([1, 1]), first = both([1, 0]), second = both([0, 1])
  let apart = 0
  for (let i = 0; i < all.length; i++) apart = Math.max(apart, Math.abs(all[i] - first[i] - second[i]))
  check(apart < 1e-4, `each part alone adds up to all of them, slowed down too — off by ${apart}`)
  const m = new StemPlayer(RATE)
  m.load([clicks(6, 220)], [1], null)
  m.play({ when: 0, from: 0, ratio: 1 })
  run(m, 1); m.setGain(0, 0); run(m, 0.1, 1)
  check(run(m, 1, 1.1).every(v => v === 0), 'a part switched off is silent')
  m.setGain(0, 1); run(m, 0.1, 2.1)
  check(Math.abs((onsets(run(m, 1, 2.2))[0] ?? 9) - 0.3) < 0.002, 'switched on again, still in time')

  // ── starting at a given moment, jumping, stopping ──
  const j = new StemPlayer(RATE)
  j.load([clicks(20, 220)], [1], null)
  j.play({ when: 0.2, from: 0.4, ratio: 1 })
  check(Math.abs(onsets(run(j, 0.5))[0] - 0.3) < 0.002, 'starts when it is told to')
  j.play({ when: 0.5, from: 10.3, ratio: 1 })
  check(Math.abs(onsets(run(j, 0.4, 0.5))[0] - 0.2) < 0.002, 'a jump while playing: the wait for the fade is made up for')
  j.stop()
  const tail = run(j, 0.2, 0.9)
  check(tail.subarray(Math.round(0.013 * RATE)).every(v => v === 0) && !j.playing, 'stops in a moment')

  // ── two clocks: the recording starts 1 s later than the notes and runs 2 % slower ──
  const c = new StemPlayer(RATE)
  c.load([clicks(30, 220)], [1], [[0, 1], [20, 21.4]])
  c.play({ when: 0, from: 5, ratio: 1 })
  const got = onsets(run(c, 6)), want = Array.from({ length: 60 }, (_, k) => (0.5 * k - 1) / 1.02 - 5).filter(t => t > 0.05 && t < 5.9)
  check(want.every(t => got.some(g => Math.abs(g - t) < 0.012)), 'notes from elsewhere: the recording follows them')

  // ── the end ──
  const e = new StemPlayer(RATE)
  e.load([clicks(1, 220)], [1], null)
  e.play({ when: 0, from: 0.9, ratio: 0.5 })
  const end = run(e, 2)
  check(end.every(Number.isFinite) && end.subarray(RATE).every(v => v === 0), 'past its end: silence')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
