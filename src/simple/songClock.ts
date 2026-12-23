import { useStore } from '../store'
import { heardSongTime, useWaiting } from '../practice/listen'

// ── Where the song is, for everything that moves on the play screen ──────────
// The falling notes, the sheet music's playhead and the hands on the keys all ask
// here, once a frame, so they can't drift apart: the place in the song you're
// hearing right now, between the screen's own updates too. Stopping (or waiting
// for your notes) steps back by the time sound takes to reach you; that step is
// spread over a few frames instead of a jerk.

const FAR = 0.4           // further apart than this it's a jump, shown at once
let shown = 0, frame = -1, slip = 0, was = ''

export function songNow(perf: number = performance.now()): number {
  if (perf === frame) return shown
  const past = Math.max(0, (perf - frame) / 1000)
  frame = perf
  const s = useStore.getState(), w = useWaiting.getState()
  const how = w.holding && w.at !== null ? 'waiting' : s.playbackState
  const at = how === 'waiting' ? w.at! : how === 'playing' ? heardSongTime(perf) : s.currentTime
  slip = how === was ? slip * Math.exp(-past * 25) : Math.abs(shown - at) < FAR ? shown - at : 0
  was = how
  shown = at + slip
  return shown
}

/** Calls `draw` once a frame with the song's place, for as long as it's wanted */
export function eachFrame(draw: (time: number, perf: number) => void): () => void {
  let id = requestAnimationFrame(function tick(perf) { draw(songNow(perf), perf); id = requestAnimationFrame(tick) })
  return () => cancelAnimationFrame(id)
}

/** The system asks for less movement */
export const calmScreen = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
