import type { ParsedMidi } from '../types'
import type { ArrangedNote, Arrangement } from '../practice/arranger'
import { arrangeBytes } from '../practice/arrangeSong'
import { readParts, type PartRole } from '../practice/partRoles'
import { isPracticePiano } from '../utils/practiceReadiness'
import { parseMidiBuffer } from '../utils/midiParser'
import type { HandAssignOptions } from '../utils/handAssignment'
import { splitForBeginner } from './splitForBeginner'

// ── How much of a song you play (simple view) ────────────────────────────────
//   tune   the tune alone, one note at a time, for the right hand
//   easy   the tune, and single low notes for the left hand: one where the bar
//          starts, another halfway when the harmony moves on
//   full   the song's own piano, both hands as written; a song without one gets
//          the Lesson arranger's (tune, chords and bass)
// Notes are only left out or moved by whole octaves, never moved in time: the
// song still fits the real recording, and the band plays all of it as before.
// Made in memory each time a song opens; no file is written.

export type Level = 'tune' | 'easy' | 'full'
export const LEVELS: Level[] = ['tune', 'easy', 'full']

const TOGETHER = 0.03
/** the left hand's single notes: E2 to E flat 3, so the hand hardly moves */
const LEFT_LOW = 40
/** a piano that plays in less of the song than this isn't the part to learn */
const SELDOM = 0.25

/** One note at a time, none faster than about two to a beat: quicker than that a
 *  beginner can't follow (a singer's slides and grace notes are written as notes of
 *  their own). Of two too close together, the one on the beat stays, or the longer. */
export function calm<N extends { midi: number; time: number; duration: number }>(notes: N[], beats: number[]): N[] {
  const out: N[] = []
  let beat = 0
  const beatLength = (t: number) => { while (beat + 2 < beats.length && beats[beat + 1] <= t) beat++; return beats.length > 1 ? beats[beat + 1] - beats[beat] : 0.5 }
  const weight = (n: N, length: number) => {
    const at = beats.length > 1 ? (((n.time - beats[beat]) / length) % 1 + 1) % 1 : 0.25
    const off = Math.min(at, 1 - at, Math.abs(at - 0.5) + 0.12)   // from the beat, or (a little less) the half beat
    return n.duration / length - 2 * off
  }
  let lastWeight = 0
  for (const n of [...notes].sort((a, b) => a.time - b.time || b.midi - a.midi)) {
    const last = out[out.length - 1], length = beatLength(n.time), w = weight(n, length)
    const apart = Math.max(0.2, Math.min(0.3, 0.45 * length))
    if (last && n.time - last.time < TOGETHER) continue          // struck together: the top one
    if (last && n.time - last.time < apart) {
      const end = Math.max(last.time + last.duration, n.time + n.duration)
      const before = out[out.length - 2]
      if (w > lastWeight + 0.15 && (!before || n.time - before.time >= apart)) { out[out.length - 1] = { ...n, duration: end - n.time }; lastWeight = w }
      else last.duration = end - last.time
      continue
    }
    out.push({ ...n }); lastWeight = w
  }
  out.forEach((n, i) => { const next = out[i + 1]; if (next) n.duration = Math.max(0.08, Math.min(n.duration, next.time - n.time - 0.02)) })
  return out
}

/** The tune of an arrangement: the one it added, or the top of the right hand */
function tuneOf(a: Arrangement): ArrangedNote[] {
  const added = a.notes.filter(n => n.part === 'tune')
  if (added.length) return added
  const right = a.notes.filter(n => n.hand === 'R')
  return (right.length ? right : a.notes).map(n => ({ ...n, hand: 'R' as const }))
}

/** The left hand: the lowest note where each bar starts, and halfway when it's another one */
export function lowNotes<N extends { midi: number; time: number; duration: number }>(left: N[], bars: number[], duration: number): N[] {
  const out: N[] = []
  const sorted = [...left].sort((a, b) => a.time - b.time || a.midi - b.midi)
  for (let i = 0; i < bars.length; i++) {
    const start = bars[i], end = bars[i + 1] ?? duration, half = (start + end) / 2
    for (const [from, to] of [[start, half], [half, end]]) {
      // the notes struck here, the first quarter of the bar at most: the lowest of them
      const here = sorted.filter(n => n.time >= from - 0.06 && n.time < Math.min(to - 0.06, from + (end - start) / 4))
      if (!here.length) continue
      const n = here.reduce((a, b) => (b.midi < a.midi ? b : a))
      const midi = LEFT_LOW + ((n.midi - LEFT_LOW) % 12 + 12) % 12
      const last = out[out.length - 1]
      if (last && from === half && last.midi === midi && last.time >= start - 0.06) { last.duration = to - last.time - 0.05; continue }
      out.push({ ...n, midi, duration: Math.max(0.2, to - n.time - 0.05) })
    }
  }
  return out
}

/** What a level keeps of an arrangement */
export function pickLevel(level: 'tune' | 'easy'): (a: Arrangement, song: { beats: number[]; bars: number[]; duration: number }) => ArrangedNote[] {
  return (a, song) => {
    const tune = calm(tuneOf(a), song.beats)
    if (level === 'tune') return tune
    const left = lowNotes(a.notes.filter(n => n.hand === 'L'), song.bars, song.duration)
      // never at or over the tune
      .map(n => { const low = Math.min(...tune.filter(x => x.time < n.time + n.duration && x.time + x.duration > n.time).map(x => x.midi)); return n.midi >= low - 2 && n.midi - 12 >= 21 ? { ...n, midi: n.midi - 12 } : n })
    return [...tune, ...left]
  }
}

const SINGER = /\b(vocals?|voice|singer|melody|gesang|voix|canto)\b/i
/** The parts' jobs as Orfeo reads them, but a track called Vocals is the tune */
function rolesOf(song: ParsedMidi): Record<number, PartRole> | undefined {
  const singer = song.tracks.filter(t => !t.isDrum && SINGER.test(t.name ?? '')).sort((a, b) => b.notes.length - a.notes.length)[0]
  if (!singer) return undefined
  const roles: Record<number, PartRole> = { [singer.index]: 'melody' }
  for (const p of readParts(song.tracks, { duration: song.duration })) if (p.role === 'melody' && p.track !== singer.index) roles[p.track] = 'line'
  return roles
}

/** The piano tracks that only play now and then, beside other instruments */
function seldomPianos(song: ParsedMidi): number[] {
  const pianos = song.tracks.filter(t => isPracticePiano(t))
  if (!pianos.length || pianos.length === song.tracks.filter(t => !t.isDrum).length) return []
  const windows = (ts: typeof pianos) => new Set(ts.flatMap(t => t.notes.map(n => Math.floor(n.time / 2)))).size
  return windows(pianos) < SELDOM * Math.max(1, song.duration / 2) ? pianos.map(t => t.index) : []
}

/** The song as this level plays it. `song`: as it came from the file (its empty bars
 *  already skipped, or not). Its own bytes stay with it, so it's still the same song. */
export function songAtLevel(song: ParsedMidi, level: Level, options: HandAssignOptions = {}): ParsedMidi {
  const raw = song._raw
  if (!raw) return song
  const leaveOut = seldomPianos(song)
  const ownPiano = song.tracks.some(t => isPracticePiano(t)) && !leaveOut.length
  if (level === 'full' && ownPiano) return splitForBeginner(song, options)
  const { bytes, arrangement } = arrangeBytes(raw, { mode: 'tune', options, leaveOut, roles: rolesOf(song), ...(level === 'full' ? {} : { pick: pickLevel(level) }) })
  // nothing to make a part from (drums alone): as it is
  if (!arrangement.notes.length) return splitForBeginner(song, options)
  const made = parseMidiBuffer(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, song.fileName, (song as any)._filePath ?? '', options)
  const hands: Record<number, 'L' | 'R'> = {}
  // the two tracks written last
  for (const [name, hand] of [['Piano Right Hand', 'R'], ['Piano Left Hand', 'L']] as const) {
    const t = [...made.tracks].reverse().find(x => x.name === name)
    if (t) { hands[t.index] = hand; for (const n of t.notes) n.hand = hand }
  }
  return Object.assign(made, { _beginnerHands: hands, _handsUnchecked: true, _origRaw: song._origRaw ?? raw, _leadTick: song._leadTick ?? 0, _leadSec: song._leadSec ?? 0 })
}
