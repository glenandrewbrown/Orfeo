import { create } from 'zustand'
import type { SongPrep, SongPrepNews } from '../types'
import { t } from '../utils/i18n'
import type { ShelfSong } from './shelf'

// ── Songs getting ready (simple view) ────────────────────────────────────────
// A recording is taken apart and its notes found in the main process
// (electron/songPrep.ts), which takes a few minutes a song. Here: which ones,
// how far, and asking for it. The song can be listened to meanwhile.
interface SongPrepUi {
  /** the Score Transcriber folder is on this computer */
  able: boolean
  songs: SongPrep[]
}
export const useSongPrep = create<SongPrepUi>(() => ({ able: false, songs: [] }))

/** The recording a song could be learnt from: it has no notes yet, and isn't one of the demos */
export const toPrepare = (song: ShelfSong): string | null => (!song.notes && !song.demo && song.audio?.path) || null

export function getReady(songs: ShelfSong[]): void {
  const paths = songs.map(toPrepare).filter((p): p is string => !!p)
  if (paths.length) void window.electronAPI.prepareSongs(paths)
}

/** What to say when a song is finished, or can't be */
export function prepWords(n: Pick<SongPrepNews, 'ready' | 'failed'>, title: string): string | null {
  if (n.ready) return t`"${title}" is ready to play!`
  if (!n.failed) return null
  if (n.failed.why === 'too-long') return t`"${title}" is too long to make notes for. Songs up to 15 minutes work.`
  if (n.failed.why === 'silent') return t`There's nothing to hear in "${title}".`
  return t`Couldn't make the notes for "${title}". You can still listen to it.`
}

/** Follows what the main process does; `done` when a song is finished or given up */
export function followSongPrep(done: (n: SongPrepNews) => void): void {
  window.electronAPI.onSongPrep(n => {
    useSongPrep.setState({ songs: n.songs })
    if (n.ready || n.failed) done(n)
  })
  void window.electronAPI.songPrep().then(p => useSongPrep.setState({ able: p.able, songs: p.songs }))
}
