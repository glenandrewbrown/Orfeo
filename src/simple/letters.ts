import type { NoteNaming } from '../types'
import type { DetectedKey } from '../utils/keyDetection'
import { getNoteName } from '../utils/noteNames'
import { fifthsOf, spell } from '../notation/score'

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

/** The song's key signature, transposed as it's played: sharps above 0, flats below */
export function songFifths(key: DetectedKey | null | undefined): number {
  return key ? fifthsOf((((key.semitone + (key.transpose ?? 0)) % 12) + 12) % 12, key.isMinor) : 0
}

/** A note's name as the sheet music writes it: F♯ where there's a sharp before the
 *  F, never G♭ on the key below it */
export function letterFor(midi: number, fifths: number, naming: NoteNaming): string {
  // the names of the simple view are there to be read: Hidden and Sargam are for the full Orfeo
  const names = naming === 'hidden' || naming === 'sargam' ? 'english' : naming
  const [step, sign] = spell(midi, fifths).split('/')[0]
  if (names === 'central-european' && step === 'b' && sign) return 'B'
  return getNoteName(STEP[step], names) + (sign === '#' ? '♯' : sign ? '♭' : '')
}
