import { create } from 'zustand'
import type { ParsedMidi } from '../types'
import { useStore } from '../store'
import { loadRecording, setRecordingSync, setVoice, unloadRecording, useRecording, type Voice } from '../audio/recording'
import { handPositions, type HandNote, type HandPosition } from './handPositions'
import { LEVELS, songAtLevel, type Level } from './levels'
import { notesTime, nudged, type SongParts, type SyncPoint } from './songParts'
import type { ShelfSong } from './shelf'

// ── Playing along (simple view) ──────────────────────────────────────────────
// What a song being played has beside practice mode: how much of it you play
// (levels.ts), where the hands go (handPositions.ts), and the real recording with
// its singer, band and piano each on or off (audio/recording.ts). Without a
// recording the song's own MIDI band stands in, as one switch.

/** What helps you find the key, on every note */
export type Help = 'fingers' | 'letters' | 'none'
export const HELPS: Help[] = ['fingers', 'letters', 'none']
export type Heard = Record<Voice, boolean>
/** How a recording is known to run against the notes: made by hand or matched by Orfeo, kept per song */
export interface Matched { nudge?: number; sync?: SyncPoint[] }

interface PlayAlong {
  level: Level
  help: Help
  heard: Heard
  matched: Record<string, Matched>
  /** where each hand goes, through the song */
  places: Record<'L' | 'R', HandPosition[]>
  /** the song's MIDI has other instruments than your part */
  hasBand: boolean
}
export const usePlayAlong = create<PlayAlong>(() => ({
  level: 'easy', help: 'fingers', heard: { vocals: true, band: true, piano: true, song: true }, matched: {},
  places: { L: [], R: [] }, hasBand: false,
}))

const keep = (data: Record<string, unknown>) => { window.electronAPI?.setPrefs?.(data)?.catch?.(() => {}) }
export function restorePlayAlong(p: any): void {
  if (LEVELS.includes(p?.simpleLevel)) usePlayAlong.setState({ level: p.simpleLevel })
  if (HELPS.includes(p?.simpleHelp)) usePlayAlong.setState({ help: p.simpleHelp })
  if (p?.simpleHeard && typeof p.simpleHeard === 'object') usePlayAlong.setState(s => ({ heard: { ...s.heard, ...p.simpleHeard } }))
  if (p?.simpleMatched && typeof p.simpleMatched === 'object') usePlayAlong.setState({ matched: p.simpleMatched })
}

// ── The song open now ────────────────────────────────────────────────────────
let source: ParsedMidi | null = null
let parts: { key: string; files: Parameters<typeof loadRecording>[0]; sync: SyncPoint[] | null; seconds: number } | null = null

/** The real recording that can play with these notes: taken apart, or whole once
 *  it's known how the two run together. null: only the notes. */
export async function findRecording(song: ShelfSong): Promise<typeof parts> {
  if (!song.audio) return null
  const p: SongParts | null = await window.electronAPI.songParts(song.audio.path).catch(() => null)
  const own = usePlayAlong.getState().matched[song.key]
  if (p) return { key: song.key, files: p.stems.length ? p.stems : [{ role: 'song', path: song.audio.path }], sync: p.sync, seconds: p.duration }
  return own?.sync ? { key: song.key, files: [{ role: 'song', path: song.audio.path }], sync: own.sync, seconds: 0 } : null
}
const syncNow = () => parts && nudged(parts.sync, usePlayAlong.getState().matched[parts.key]?.nudge ?? 0)

/** The song as you'll play it, ready for the store */
export function setSource(song: ParsedMidi, recording: typeof parts): ParsedMidi {
  source = song
  parts = recording
  return atLevel()
}
function atLevel(): ParsedMidi {
  const s = useStore.getState()
  const midi = songAtLevel(source!, usePlayAlong.getState().level, { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers })
  // a recording goes on after its last note: the song ends when it does
  if (parts?.seconds) midi.duration = Math.max(midi.duration, notesTime(parts.seconds, syncNow()))
  return midi
}
export const startRecording = (): void => {
  if (parts) void loadRecording(parts.files, syncNow(), usePlayAlong.getState().heard)
  else unloadRecording()
}
export function closePlayAlong(): void {
  source = null; parts = null
  unloadRecording()
  usePlayAlong.setState({ places: { L: [], R: [] }, hasBand: false })
}

// ── Once the song is in the store and the hands are known ────────────────────
export function songIsIn(): void {
  const s = useStore.getState()
  const of = (hand: 'L' | 'R') => s.tracks.filter(t => t.practicePart && t.practiceHand === hand)
    .flatMap(t => s.midi?.tracks.find(x => x.index === t.index)?.notes ?? []) as HandNote[]
  usePlayAlong.setState({
    places: { L: handPositions(of('L'), 'L'), R: handPositions(of('R'), 'R') },
    hasBand: s.tracks.some(t => !t.practicePart),
  })
  applyHeard()
}

/** Another level, at the same place in the song: the notes change, nothing else */
export function setLevel(level: Level, put: (midi: ParsedMidi) => void): void {
  if (level === usePlayAlong.getState().level) return
  usePlayAlong.setState({ level })
  keep({ simpleLevel: level })
  if (source) put(atLevel())
}
export function setHelp(help: Help): void { usePlayAlong.setState({ help }); keep({ simpleHelp: help }) }

// ── What you hear ────────────────────────────────────────────────────────────
export function setHeard(v: Voice, on: boolean): void {
  const heard = { ...usePlayAlong.getState().heard, [v]: on }
  usePlayAlong.setState({ heard })
  keep({ simpleHeard: heard })
  applyHeard()
}
/** The recording plays its own band: the song's MIDI one is silent beside it */
export function applyHeard(): void {
  const { heard } = usePlayAlong.getState(), { state, voices } = useRecording.getState()
  for (const v of voices) setVoice(v, heard[v])
  const real = state === 'ready' || state === 'loading' || (!!parts && state === null)
  const muted = real || !heard.band
  const s = useStore.getState()
  if (s.tracks.some(t => !t.practicePart && t.muted !== muted)) useStore.setState({ tracks: s.tracks.map(t => (t.practicePart ? t : { ...t, muted })) })
}
// a recording that couldn't be read: the MIDI band plays after all
useRecording.subscribe((r, prev) => { if (r.state !== prev.state && useStore.getState().simpleView) applyHeard() })

// ── In step with each other ──────────────────────────────────────────────────
export const NUDGE = 0.05
export const MOST_NUDGE = 2
export const nudgeOf = (key: string): number => usePlayAlong.getState().matched[key]?.nudge ?? 0
/** The recording heard sooner (+) or later (−) against the notes */
export function nudge(key: string, by: number): void {
  const was = usePlayAlong.getState().matched
  const next = Math.round(Math.max(-MOST_NUDGE, Math.min(MOST_NUDGE, nudgeOf(key) + by)) * 1000) / 1000
  const matched = { ...was, [key]: { ...was[key], nudge: next } }
  usePlayAlong.setState({ matched })
  keep({ simpleMatched: matched })
  if (parts?.key === key) setRecordingSync(syncNow())
}
export function resetNudge(key: string): void { nudge(key, -nudgeOf(key)) }
/** Orfeo has worked out how a whole recording runs against the notes */
export function keepMatch(key: string, sync: SyncPoint[]): void {
  const matched = { ...usePlayAlong.getState().matched, [key]: { sync } }
  usePlayAlong.setState({ matched })
  keep({ simpleMatched: matched })
}
