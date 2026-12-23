import type { SongPractice } from '../utils/practiceReadiness'

// ── The part a beginner plays (simple view) ──────────────────────────────────
// Practice mode only opens a lesson: hands checked by a person, two tracks. The
// simple view opens any song that has notes, so it takes the best there is:
//   the piano's two hands, checked or not;
//   the piano or keyboard tracks, each the hand most of its notes are read as;
//   no keyboard at all: the busiest instrument, as a tune for the right hand.
// What it picks is only shown and heard; nothing is marked as checked or saved.

export interface BeginnerPart { hands: Record<number, 'L' | 'R'>; onlyHand: 'L' | 'R' | null }

export const withOnly = (hands: Record<number, 'L' | 'R'>): BeginnerPart => {
  const used = new Set(Object.values(hands))
  return { hands, onlyHand: used.size === 1 ? [...used][0] : null }
}

export function beginnerHands(
  state: SongPractice,
  keyboards: Record<number, 'L' | 'R'> | null,
  tracks: { index: number; isDrum?: boolean; group?: string }[],
  parts: { index: number; notes: unknown[] }[],
): BeginnerPart | null {
  if (state.state === 'ready' || state.state === 'check') return { hands: { [state.left]: 'L', [state.right]: 'R' }, onlyHand: null }
  if (state.state === 'one-hand') return { hands: { [state.track]: state.hand }, onlyHand: state.hand }
  if (keyboards) return withOnly(keyboards)
  const plays = (i: number) => parts.find(p => p.index === i)?.notes.length ?? 0
  const tunes = tracks.filter(t => !t.isDrum && plays(t.index) > 0)
  // a bass line is a last resort for a tune
  const pick = (tunes.some(t => t.group !== 'bass') ? tunes.filter(t => t.group !== 'bass') : tunes)
    .reduce<{ index: number } | null>((best, t) => (!best || plays(t.index) > plays(best.index) ? t : best), null)
  return pick ? withOnly({ [pick.index]: 'R' }) : null
}
