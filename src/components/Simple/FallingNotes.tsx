import { useEffect, useMemo, useRef } from 'react'
import { useStore } from '../../store'
import { usePractice, practisedHand } from '../../practice/practiceMode'
import { useListen, useWaiting } from '../../practice/listen'
import type { Outcome } from '../../practice/matcher'
import { buildKeyLayoutViewPx } from '../../utils/keyLayout'
import { startKeyView } from '../../utils/keyView'
import { useLetter } from './useLetter'
import { usePlayAlong } from '../../simple/playAlong'
import { calmScreen, eachFrame } from '../../simple/songClock'

// ── The falling notes (simple view) ──────────────────────────────────────────
// Your notes come down onto the keys right under them. Each is a big rounded bar in
// its hand's colour, with the finger (or the letter) to play it with where it
// lands. Behind them, a soft lane shows the five keys the hand is on, so where it
// has to move can be seen coming. The full Orfeo's piano roll does far more; this
// one is for looking at from a piano stool.

const HANDS = { L: { fill: '#2b62d9', dark: '#1d479f' }, R: { fill: '#d9482f', dark: '#a53220' } } as const
const LINE = 'rgba(42, 28, 51, 0.13)', LANE = 'rgba(42, 28, 51, 0.045)', PAPER = '#ffffff'
const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12)

interface Falling { midi: number; time: number; end: number; hand: 'L' | 'R'; finger?: number; next: number }
interface Burst { midi: number; hand: 'L' | 'R'; at: number }
const BURST_MS = 520

/** Your part of the song as it'll fall: both hands, lowest first where they start together */
function useFalling(): Falling[] {
  const midi = useStore(s => s.midi), tracks = useStore(s => s.tracks)
  const shift = useStore(s => s.detectedKey?.transpose ?? 0)
  const places = usePlayAlong(s => s.places)   // the fingers are on the notes once the places are known
  return useMemo(() => {
    const out: Falling[] = []
    for (const t of tracks) {
      if (!t.practicePart || !t.practiceHand) continue
      for (const n of midi?.tracks.find(x => x.index === t.index)?.notes ?? []) {
        out.push({ midi: n.midi + shift, time: n.time, end: n.time + n.duration, hand: t.practiceHand, finger: (n as { finger?: number }).finger, next: Infinity })
      }
    }
    out.sort((a, b) => a.time - b.time || a.midi - b.midi)
    const last = new Map<number, Falling>()
    for (const n of out) { const before = last.get(n.midi); if (before) before.next = n.time; last.set(n.midi, n) }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midi, tracks, shift, places])
}

export default function FallingNotes() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const notes = useFalling()
  const latest = useRef(notes)
  latest.current = notes
  const letter = useLetter(), letterOf = useRef(letter)
  letterOf.current = letter
  const bursts = useRef<Burst[]>([])

  useEffect(() => { startKeyView() }, [])

  // a right note: a burst where it landed
  useEffect(() => {
    let seen: Outcome | undefined = useListen.getState().recent[0]
    return useListen.subscribe(s => {
      const now = performance.now()
      for (const o of s.recent) {
        if (o === seen) break
        if (o.kind === 'hit') bursts.current.push({ midi: o.exp.midi, hand: o.exp.hand, at: now })
      }
      seen = s.recent[0]
      bursts.current = bursts.current.filter(b => now - b.at < BURST_MS)
    })
  }, [])

  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext('2d')!
    const calm = calmScreen()
    let w = 0, h = 0
    const fit = () => {
      const dpr = window.devicePixelRatio || 1
      w = el.clientWidth; h = el.clientHeight
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(el); fit()
    const font = getComputedStyle(el).fontFamily

    const draw = (t: number, perf: number) => {
      if (!w || !h) return
      const s = useStore.getState(), { places, help } = usePlayAlong.getState()
      const mine = practisedHand(), waiting = useWaiting.getState().holding
      const keys = buildKeyLayoutViewPx(w, s.keyView, s.keyViewLo, s.keyViewHi)
      const key = (m: number) => keys[m - s.keyViewLo]
      // as far ahead as reads easily: a beat never smaller than the number on it
      const beat = 60 / (s.originalBpm || 120), scale = Math.max(h / 4.2, 50 / beat)
      const y = (time: number) => h - (time - t) * scale
      const until = t + h / scale

      ctx.clearRect(0, 0, w, h)
      // the lanes of the black keys, so eyes find the way down to the key
      ctx.fillStyle = LANE
      for (let m = s.keyViewLo; m <= s.keyViewHi; m++) if (isBlack(m)) { const k = key(m); ctx.fillRect(k.x, 0, k.width, h) }

      // where the hands are, and where they go next
      for (const hand of ['L', 'R'] as const) {
        if (mine !== 'B' && mine !== hand) continue
        places[hand].forEach((p, i) => {
          const from = i ? p.from : -Infinity
          if (from > until || p.to < t) return
          const a = key(p.low), b = key(p.high)
          if (!a || !b) return
          const bottom = Math.min(h + 20, y(from) - 3), top = Math.max(-20, Number.isFinite(p.to) ? y(p.to) + 3 : -20)
          ctx.globalAlpha = 0.11
          ctx.fillStyle = HANDS[hand].fill
          ctx.beginPath(); ctx.roundRect(a.x, top, b.x + b.width - a.x, bottom - top, 12); ctx.fill()
          ctx.globalAlpha = 1
        })
      }

      // the bars
      ctx.fillStyle = LINE
      for (const b of s.barStarts) if (b >= t - 0.02 && b < until) ctx.fillRect(0, Math.round(y(b)) - 1, w, 2)

      // the notes
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      const all = latest.current
      const put = (n: Falling) => {
        const k = key(n.midi)
        if (!k) return
        const black = isBlack(n.midi), ours = mine === 'B' || mine === n.hand, colour = HANDS[n.hand]
        const inset = black ? 0 : Math.max(2, k.width * 0.07), nw = k.width - inset * 2
        const long = Math.max((Math.min(n.end, n.next - 0.03) - n.time) * scale, Math.min(nw, (n.next - n.time) * scale - 4, 34))
        const bottom = y(n.time) - 1, top = bottom - long
        const r = Math.min(nw / 2.4, 14, long / 2)
        ctx.globalAlpha = ours ? 1 : 0.28
        ctx.fillStyle = black ? colour.dark : colour.fill
        ctx.beginPath(); ctx.roundRect(k.x + inset, top, nw, long, r); ctx.fill()
        // the note the song waits for shines until it's played
        if (waiting && ours && Math.abs(n.time - t) < 0.06) {
          ctx.strokeStyle = PAPER; ctx.lineWidth = 3
          ctx.globalAlpha = calm ? 0.9 : 0.55 + 0.45 * Math.sin(perf / 190)
          ctx.beginPath(); ctx.roundRect(k.x + inset + 2.5, top + 2.5, nw - 5, long - 5, Math.max(1, r - 2)); ctx.stroke()
          ctx.globalAlpha = 1
        }
        const says = !ours ? '' : help === 'fingers' ? (n.finger ? String(n.finger) : '') : help === 'letters' ? letterOf.current(n.midi) : ''
        if (says && long > 13) {
          const size = Math.min(26, nw * (says.length > 2 ? 0.44 : 0.62), long * 0.86)
          ctx.fillStyle = PAPER
          ctx.font = `700 ${size}px ${font}`
          ctx.fillText(says, k.x + k.width / 2, bottom - Math.min(long / 2, size * 0.72))
        }
      }
      let last = all.length
      for (let i = 0; i < all.length; i++) if (all[i].time > until) { last = i; break }
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip()
      // the hand Orfeo plays goes behind yours
      for (const ours of [false, true]) for (let i = 0; i < last; i++) {
        const n = all[i]
        if (Math.max(n.end, n.time + 34 / scale) < t || (mine === 'B' || mine === n.hand) !== ours) continue
        put(n)
      }
      ctx.restore()
      ctx.globalAlpha = 1

      for (const b of bursts.current) {
        const p = (perf - b.at) / BURST_MS, k = key(b.midi)
        if (p < 0 || p >= 1 || !k) continue
        const x = k.x + k.width / 2, out = 1 - (1 - p) ** 3
        ctx.globalAlpha = 1 - p
        ctx.fillStyle = HANDS[b.hand].fill
        if (calm) { ctx.fillRect(k.x, h - 8, k.width, 8); continue }
        for (let i = 0; i < 7; i++) {
          const a = Math.PI * (i + 0.5) / 7, far = (26 + (i % 2) * 18) * out + k.width * 0.4
          ctx.beginPath(); ctx.arc(x - Math.cos(a) * far, h - Math.sin(a) * far - 4, 5.5 * (1 - p * 0.6), 0, Math.PI * 2); ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    }
    const stop = eachFrame(draw)
    return () => { stop(); ro.disconnect() }
  }, [])

  const hand = usePractice(s => s.hand)
  return <canvas ref={canvas} className="simple-falling" data-hand={hand} aria-hidden />
}
