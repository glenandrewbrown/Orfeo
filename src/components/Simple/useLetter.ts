import { useCallback } from 'react'
import { useStore } from '../../store'
import { letterFor, songFifths } from '../../simple/letters'

/** Names the open song's notes, the same way on the sheet, the falling notes and the keys */
export function useLetter(): (midi: number) => string {
  const naming = useStore(s => s.noteNaming), fifths = useStore(s => songFifths(s.detectedKey))
  return useCallback(midi => letterFor(midi, fifths, naming), [fifths, naming])
}
