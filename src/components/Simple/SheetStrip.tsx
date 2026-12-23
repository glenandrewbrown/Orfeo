import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../store'
import { usePractice, practisedHand } from '../../practice/practiceMode'
import { barWeight, clefsFor, drawSystem, fitPage, lineStart, MARGIN, TIME_ROOM, type Clefs, type PageLayout, type SystemLayout } from '../../notation/draw'
import type { ScoreBar } from '../../notation/score'
import { useLetter } from './useLetter'
import { t } from '../../utils/i18n'
import { usePlayAlong } from '../../simple/playAlong'
import { barAnchors, glide, type Anchor } from '../../simple/glide'
import { eachFrame } from '../../simple/songClock'
import { useSongScore } from '../Practice/ScoreView'

// ── The sheet music over the falling notes (simple view) ─────────────────────
// One line that slides by under a mark that stays where it is: the note on the
// mark is the note landing on the keys. The clefs stay at the left edge. Bars are
// drawn as they come near, so a long song opens as quickly as a short one.

/** How the simple view writes music: the notes alone */
export const PLAIN = { chords: 'off', pedal: false, voices: false } as const
export const SHEET = { ink: '#2a1c33', dim: '#9a93a3' }
const PER = 58                // page pixels for each part of a bar's weight (draw.ts)
const BRACE = 14              // the brace stands out left of the staff
const EMPTY = { chords: false, pedal: false }

/** The letters to write over the notes when that's what helps */
export function useSheetHelp(): { fingering: boolean; letters?: (midi: number) => string } {
  const help = usePlayAlong(s => s.help)
  const letters = useLetter()
  // the same object until it changes: the bars are drawn again when it does
  return useMemo(() => ({ fingering: help !== 'none', letters: help === 'letters' ? letters : undefined }), [help, letters])
}
export const sheetFont = () => getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif'

/** Each note's hand on its drawing, for its colour; and its finger's number (or its
 *  letter), as big as they are here, a little clear of the note and the beam */
export const markHands = (l: SystemLayout) => {
  for (const n of l.notes) {
    n.el?.classList.add(`hand-${n.hand}`)
    n.el?.querySelectorAll('.vf-annotation text').forEach(e => e.setAttribute('dy', n.hand === 'R' ? '-3.5' : '2'))
  }
}

const pedalNone = { tieIn: { R: false, L: false }, pedalIn: false, chords: 'off' as const, pedal: false }
interface BarProps {
  bar: ScoreBar; before?: ScoreBar; at: number; width: number; fifths: number; page: PageLayout; clefs: Clefs; scale: number
  help: ReturnType<typeof useSheetHelp>; onDrawn: (i: number, l: SystemLayout | null) => void; index: number
}
const Bar = memo(function Bar({ bar, before, at, width, fifths, page, clefs, scale, help, onDrawn, index }: BarProps) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const tied = (h: 'R' | 'L') => !!before?.[h][before[h].length - 1]?.tie
    try {
      const l = drawSystem(ref.current!, [bar], {
        ...pedalNone, width: width + MARGIN.left + MARGIN.right, fifths, page, clefs, start: false, textScale: scale,
        fingering: help.fingering, letters: help.letters, tieIn: { R: tied('R'), L: tied('L') },
        showTime: () => !before || before.num !== bar.num || before.den !== bar.den,
        ink: SHEET.ink, dim: SHEET.dim, chordInk: SHEET.ink, font: sheetFont(),
      })
      markHands(l)
      onDrawn(index, l)
    } catch (e) { console.error('[score] could not draw bar', bar.n, e) }
    return () => onDrawn(index, null)
  }, [bar, before, width, fifths, page, clefs, scale, help, onDrawn, index])
  return <div ref={ref} style={{ position: 'absolute', top: 0, left: at - MARGIN.left, width: width + MARGIN.left + MARGIN.right, height: page.height }} />
})

/** Staff lines with nothing on them: under the clefs, and before the first bar */
function Lines({ bar, width, fifths, page, clefs, scale, start }: Pick<BarProps, 'bar' | 'width' | 'fifths' | 'page' | 'clefs' | 'scale'> & { start: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const gap = [{ pos: 0, len: bar.units, keys: null, tie: false, time: bar.start, ghost: true }]
    try {
      drawSystem(ref.current!, [{ ...bar, R: gap, L: gap, R2: undefined, L2: undefined, chords: [], pedal: [] }], {
        ...pedalNone, width: width + MARGIN.left + MARGIN.right, fifths, page, clefs, start, textScale: scale, showTime: () => false,
        ink: SHEET.ink, dim: SHEET.dim, chordInk: SHEET.ink, font: sheetFont(),
      })
    } catch (e) { console.error('[score] could not draw the staff', e) }
  }, [bar, width, fifths, page, clefs, scale, start])
  return <div ref={ref} style={{ width: width + MARGIN.left + MARGIN.right, height: page.height }} />
}

export default function SheetStrip({ onSeek }: { onSeek: (time: number) => void }) {
  const { score } = useSongScore(PLAIN)
  const help = useSheetHelp()
  usePractice(s => s.hand)
  const mine = practisedHand()
  const box = useRef<HTMLDivElement>(null), slide = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!box.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [!score])

  const bars = score?.bars
  const fifths = score?.keyFifths ?? 0
  const clefs = useMemo(() => bars && clefsFor(bars), [bars])
  const fit = useMemo(() => {
    if (!score || size.h < 20) return null
    const f = fitPage(score, [[0, score.bars.length]], { ...EMPTY, fingering: help.fingering }, size.h - 10, 1, 1.5)
    return { page: f.lines[0], scale: f.scale }
  }, [score, size.h, help.fingering])
  // where each bar starts, in page pixels
  const { at, wide } = useMemo(() => {
    const at: number[] = [], wide: number[] = []
    let x = 0
    bars?.forEach((b, i) => {
      const before = bars[i - 1]
      const w = Math.max(120, barWeight(b) * PER) + (!before || before.num !== b.num || before.den !== b.den ? TIME_ROOM : 0)
      at.push(x); wide.push(w); x += w
    })
    return { at, wide }
  }, [bars])

  const scale = fit?.scale ?? 1
  const pin = BRACE + lineStart(fifths) + MARGIN.left + 6   // the clefs' own room
  const mark = pin * scale + Math.max(60, (size.w - pin * scale) * 0.24)   // the note being played stands here
  const lead = mark / scale + 40

  const drawn = useRef(new Map<number, SystemLayout>())
  const anchors = useRef(new Map<number, Anchor[]>())
  const onDrawn = useCallback((i: number, l: SystemLayout | null) => {
    if (!l) { drawn.current.delete(i); anchors.current.delete(i); return }
    drawn.current.set(i, l)
    anchors.current.set(i, barAnchors(l.notes.map(n => ({ time: n.time, x: at[i] - MARGIN.left + n.x })), { start: bars![i].start, x: at[i] }))
  }, [at, bars])

  // the bars on the screen, and one either side
  const [near, setNear] = useState<[number, number]>([0, 0])
  const shown = useRef(near)
  useEffect(() => {
    if (!bars?.length || !size.w) return
    let lit: Element[] = [], litKey = ''
    return eachFrame(time => {
      let i = 0
      for (let lo = 0, hi = bars.length; lo < hi;) { const m = (lo + hi) >> 1; if (bars[m].start <= time + 1e-4) { i = m; lo = m + 1 } else hi = m }
      const end = at[i] + wide[i]
      const next: Anchor = anchors.current.get(i + 1)?.[0] ?? { time: bars[i].end, x: end + 14 }
      const mine = anchors.current.get(i) ?? [{ time: bars[i].start, x: at[i] + 14 }]
      const x = glide([...mine, next], time)
      if (slide.current) slide.current.style.transform = `translate3d(${mark - x * scale}px,0,0) scale(${scale})`

      const left = x - mark / scale, right = left + size.w / scale
      let a = i, b = i
      while (a > 0 && at[a] > left) a--
      while (b < bars.length - 1 && at[b] + wide[b] < right) b++
      const want: [number, number] = [Math.max(0, a - 1), Math.min(bars.length - 1, b + 1)]
      if (want[0] !== shown.current[0] || want[1] !== shown.current[1]) { shown.current = want; setNear(want) }

      // the notes on the mark
      const here = drawn.current.get(i)
      const on = (['R', 'L'] as const).flatMap(h => {
        const mine = here?.notes.filter(n => n.hand === h && n.time <= time + 0.03) ?? []
        const last = Math.max(...mine.map(n => n.time))
        return mine.filter(n => n.time === last && n.el).map(n => n.el!)
      })
      const key = `${i}|${on.length}|${here?.notes.findIndex(n => n.el === on[0])}|${here?.notes.findIndex(n => n.el === on[on.length - 1])}`
      if (key !== litKey || on.some((e, k) => e !== lit[k])) {
        for (const e of lit) e.classList.remove('now')
        for (const e of on) e.classList.add('now')
        lit = on; litKey = key
      }
    })
  }, [bars, at, wide, scale, mark, size.w])

  if (!score || !bars?.length) return null
  return (
    <div ref={box} className={`simple-sheet only-${mine}`} role="img" aria-label={t`Sheet music`} data-score-sheet
      onClick={e => {
        const r = slide.current?.getBoundingClientRect()
        if (!r) return
        const x = (e.clientX - r.left) / scale
        const i = at.findIndex((from, k) => x >= from && x < from + wide[k])
        if (i >= 0) onSeek(bars[i].start)
      }}>
      {fit && clefs && <>
        <div className="simple-mark" style={{ left: mark - 17 }} />
        <div ref={slide} style={{ position: 'absolute', left: 0, top: 5, width: 0, height: fit.page.height, transformOrigin: '0 0', willChange: 'transform' }}>
          <div style={{ position: 'absolute', left: -lead - MARGIN.left, top: 0 }}><Lines bar={bars[0]} width={lead} fifths={fifths} page={fit.page} clefs={clefs} scale={scale} start={false} /></div>
          {bars.slice(near[0], near[1] + 1).map((b, k) => {
            const i = near[0] + k
            return <Bar key={i} index={i} bar={b} before={bars[i - 1]} at={at[i]} width={wide[i]} fifths={fifths} page={fit.page} clefs={clefs} scale={scale} help={help} onDrawn={onDrawn} />
          })}
        </div>
        <div className="simple-clefs" style={{ width: pin * scale }}>
          <div style={{ position: 'absolute', left: BRACE * scale, top: 5, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
            <Lines bar={bars[0]} width={pin + 30} fifths={fifths} page={fit.page} clefs={clefs} scale={scale} start />
          </div>
        </div>
      </>}
    </div>
  )
}
