import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../store'
import { practisedHand, usePractice } from '../../practice/practiceMode'
import { useWaitPulse } from '../../practice/practiceLights'
import { devClickKey } from '../../practice/devPlay'
import { buildKeyLayoutView } from '../../utils/keyLayout'
import { startKeyView } from '../../utils/keyView'
import { useLetter } from './useLetter'
import { t } from '../../utils/i18n'
import { usePlayAlong } from '../../simple/playAlong'
import { placeAt } from '../../simple/handPositions'
import { useSimple } from '../../simple/simpleView'

// ── The keys (simple view) ───────────────────────────────────────────────────
// The bottom of the play screen, wide enough to see from a piano stool: which keys
// your hands are on, each with its finger's number, and, just before a hand has to
// move, where it goes. Keys light as they sound and shine while the song waits for
// them; a key pressed with the mouse plays.

/** A hand's next place shows this long before it's needed, in the song's seconds */
const SOON = 2
const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12)

interface Spot { hand: 'L' | 'R'; finger: number; soon: boolean }
/** What's under each finger now, and where the fingers go next */
function useSpots(): Map<number, Spot> {
  const places = usePlayAlong(s => s.places)
  usePractice(s => s.hand)
  const playing = useSimple(s => s.at === 'play')
  const mine = practisedHand()
  const hands = !playing ? [] : mine === 'B' ? ['L', 'R'] as const : [mine]
  // redrawn when a hand moves, not on every tick of the song's clock
  const where = useStore(s => hands.map(h => {
    const { now, next } = placeAt(places[h], s.currentTime)
    return `${now ? places[h].indexOf(now) : -1}${next && next.from - s.currentTime < SOON ? '>' : ''}`
  }).join('|'))
  const shift = useStore(s => s.detectedKey?.transpose ?? 0)
  return useMemo(() => {
    const out = new Map<number, Spot>()
    where.split('|').forEach((w, i) => {
      const hand = hands[i], at = parseInt(w)
      if (!hand || at < 0) return
      if (w.endsWith('>')) for (const k of places[hand][at + 1]?.keys ?? []) out.set(k.midi + shift, { hand, finger: k.finger, soon: true })
      for (const k of places[hand][at].keys) out.set(k.midi + shift, { hand, finger: k.finger, soon: false })
    })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where, places, shift, mine, playing])
}

export default function SimpleKeys() {
  const view = useStore(s => s.keyView), lo = useStore(s => s.keyViewLo), hi = useStore(s => s.keyViewHi)
  const lit = useStore(s => s.activeKeys), colours = useStore(s => s.activeKeyColors)
  const letterOf = useLetter()
  const waited = useWaitPulse(s => s.keys)
  const help = usePlayAlong(s => s.help)
  const spots = useSpots()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    startKeyView()
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])

  const press = useCallback((midi: number, glide: boolean) => {
    if (devClickKey(midi, glide)) return
    ;(window as any).__orfeoPlayNote?.(midi, 0.7, glide ? 200 : 500)
  }, [])

  const keys = useMemo(() => buildKeyLayoutView(view, lo, hi), [view, lo, hi])
  const white = width / view.vw
  // a real key is six times as long as it's wide; here as long as the window has room for
  const height = Math.round(Math.max(112, Math.min(white * 3.1, window.innerHeight * 0.22, 240)))
  const disc = Math.round(Math.min(42, white * 0.7))
  return (
    <div ref={box} className="simple-piano" role="group" aria-label={t`Piano keys`} style={{ height }} data-keys={`${lo}-${hi}`}>
      {keys.map((k, i) => {
        const midi = lo + i, black = isBlack(midi), on = lit.has(midi), wait = waited.get(midi), spot = spots.get(midi)
        const name = help === 'none' ? '' : letterOf(midi)
        // the letters on every key when they're what helps; else only C, to find your way
        const letter = !black && (help === 'letters' || midi % 12 === 0)
        return (
          <div key={midi} className={`simple-pkey${black ? ' black' : ''}${on ? ' on' : ''}${wait ? ' wait' : ''}`} data-midi={midi}
            style={{ left: `${k.x * 100}%`, width: `${k.width * 100}%`, ['--lit' as string]: colours.get(midi) ?? wait ?? 'var(--hand-rh)' }}
            onPointerDown={e => { if (e.button) return; (e.target as Element).releasePointerCapture?.(e.pointerId); press(midi, false) }}
            onPointerEnter={e => { if (e.buttons & 1) press(midi, true) }}>
            {spot && help === 'fingers' && (
              <b className={`simple-finger ${spot.hand}${spot.soon ? ' soon' : ''}`} style={{ width: black ? disc * 0.86 : disc, fontSize: disc * 0.62 }}>{spot.finger}</b>
            )}
            {spot && help === 'letters' && <b className={`simple-finger ${spot.hand}${spot.soon ? ' soon' : ''}`} style={{ width: black ? disc * 0.86 : disc, fontSize: disc * (name.length > 1 ? 0.44 : 0.62) }}>{name}</b>}
            {letter && !(spot && help === 'letters') && <i>{name}</i>}
          </div>
        )
      })}
    </div>
  )
}
