import type { ParsedMidi } from '../types'
import type { HandAssignOptions } from '../utils/handAssignment'
import { parseMidiBuffer } from '../utils/midiParser'
import { copyHandTagsOntoEditBuffer, editableCopyToBuffer, midiToEditableCopy } from '../utils/noteEditorCommands'
import { songPracticeState } from '../utils/practiceReadiness'
import { guessHandsAcross, reshapePianoToHands } from '../practice/pianoSet'
import { keepHandsIn } from '../practice/handsSave'

// ── One hand at a time, for any piano song (simple view) ─────────────────────
// Hearing one hand while you play the other needs each hand on a track of its
// own, and so does the sheet music. The Lesson arranger makes that split, saves
// it as a new version and has a person check it. The simple view makes the same
// split on the song as it's opened, in memory only: no file is written, and
// nothing is marked as checked.
// The song's own bytes stay with it (_origRaw), so it's still known as the same song.
export function splitForBeginner(song: ParsedMidi, options: HandAssignOptions = {}): ParsedMidi {
  const raw = song._raw
  if (!raw) return song
  const state = songPracticeState(song.tracks, { stavePairs: song._stavePairs ?? [], options, unchecked: !!song._handsUnchecked, approved: !!song._handsApproved })
  if (state.state !== 'prepare') return song
  guessHandsAcross(state.tracks.map(i => song.tracks.find(t => t.index === i)?.notes ?? []), options)
  const copy = midiToEditableCopy(raw)
  copyHandTagsOntoEditBuffer(song, copy)
  if (!reshapePianoToHands(copy, state.tracks)) return song   // one hand throughout
  keepHandsIn(copy, { split: true })
  const split = parseMidiBuffer(editableCopyToBuffer(copy), song.fileName, (song as any)._filePath ?? '', options)
  return Object.assign(split, { _origRaw: song._origRaw ?? raw, _leadTick: song._leadTick ?? 0, _leadSec: song._leadSec ?? 0 })
}
