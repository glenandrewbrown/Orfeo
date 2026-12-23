import { useEffect, useRef } from 'react'
import { addSongs, backToSongs, useSimple } from '../../simple/simpleView'
import { useStore } from '../../store'
import { isConfirmOpen } from '../../utils/confirmController'
import { isTextEntry } from '../../utils/keyTarget'

/** The computer keyboard in the simple view: Space plays and stops, Esc goes
 *  back to the songs, Ctrl+O (⌘O) adds songs. The full Orfeo's other shortcuts are off. */
export function useSimpleKeys(playPause: (() => void) | null): void {
  const latest = useRef(playPause)
  latest.current = playPause
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEntry(e.target) || isConfirmOpen() || useStore.getState().settingsWindowOpen) return
      if (e.key === ' ') {
        // a button reached with Tab is pressed by Space, as anywhere
        if (!latest.current || (e.target as HTMLElement | null)?.closest?.('button')) return
        e.preventDefault()
        if (!e.repeat) latest.current()
      } else if (e.key === 'Escape') { if (useSimple.getState().at !== 'songs') backToSongs() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); void addSongs() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
