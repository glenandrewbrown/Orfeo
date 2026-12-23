import { create } from 'zustand'
import { useMidiSettings } from '../store/midiSettings'
import { onPlayedKey } from '../hooks/useMidiInput'

// ── Is there a piano? (simple view) ──────────────────────────────────────────
// A sound card, a mixer or a music program's ports look just like a piano to a
// computer, and a song waiting for notes from one of those would wait for ever.
// So a piano is one that has been played: the first key pressed on it since Orfeo
// opened says it's there, and from then on songs can wait for it.
const played = new Set<string>()
export const usePiano = create<{ ready: boolean }>(() => ({ ready: false }))
const look = () => {
  const ready = useMidiSettings.getState().devices.some(d => d.connected && !d.virtual && played.has(d.key))
  if (ready !== usePiano.getState().ready) usePiano.setState({ ready })
}
export function pianoPlayed(key: string): void {
  if (played.has(key)) return
  played.add(key)
  look()
}
onPlayedKey(k => { if (k.on) pianoPlayed(k.device) })
useMidiSettings.subscribe((s, prev) => { if (s.devices !== prev.devices) look() })
