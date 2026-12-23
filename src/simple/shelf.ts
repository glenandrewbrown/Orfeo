import type { LibraryFile } from '../types'
import { AUDIO_EXT, NOTES_EXT } from '../utils/songFiles'
import { stripOrfeoSuffix } from '../utils/orfeoVersioning'

// ── The song shelf (simple view) ─────────────────────────────────────────────
// The Library as a beginner sees it: one tile per song, not one per file. A
// recording and the notes of the same song share a tile when they have the
// same name in the same folder ("Song.mp3" and "Song.mid"), and so do the
// versions Orfeo saved ("Orfeo/Song_ORFEO_v2.mid"). Only file names are read,
// so the shelf is there at once however big the Library is.

export interface ShelfSong {
  /** stays the same as files are added: its picture is remembered by it */
  key: string
  title: string
  /** the file to open for its notes (falling notes, sheet music), if it has any */
  notes: LibraryFile | null
  /** the recording, if there is one */
  audio: LibraryFile | null
  demo: boolean
}

const slashes = (p: string) => p.replace(/\\/g, '/')
const noExt = (name: string) => name.replace(NOTES_EXT, '').replace(AUDIO_EXT, '')

/** "01 - My_Song" → "My Song". Only a number set off by a dot or a dash is a
 *  track number: "99 Red Balloons" keeps its 99. */
export function cleanTitle(name: string): string {
  const base = stripOrfeoSuffix(noExt(name)).replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  return base.replace(/^\d{1,3}\s*(?:[.)]|\s-)\s*(?=\S)/, '') || base
}

/** The folder a song lives in: an "Orfeo" folder holds the versions of the songs beside it */
function homeOf(path: string): string {
  const parts = slashes(path).split('/').slice(0, -1)
  if (parts[parts.length - 1]?.toLowerCase() === 'orfeo') parts.pop()
  return parts.join('/').toLowerCase()
}

// what Orfeo made from a song (audio exports, a recording's separate parts) isn't another song
const isMade = (path: string) => /\/orfeo\/(exports|stems)\//i.test(slashes(path))
const isDemo = (path: string) => /\/demo\//i.test(slashes(path))

/** Which notes file a tile opens: the newest version saved in Orfeo, then the
 *  song as it came, a MIDI file before a score, a converted copy last (its
 *  score opens it anyway, and knows when the copy is out of date) */
function notesRank(name: string): number {
  const v = name.match(/_ORFEO_v(\d+)\.midi?$/i)
  if (v) return 100 + Number(v[1])
  if (/_ORFEO(_[A-Z]+)?\.midi?$/i.test(name)) return 1
  return /\.(mid|midi|kar)$/i.test(name) ? 3 : 2
}
// the lighter copy of the same recording first
const audioRank = (name: string) => (/\.(mp3|m4a|aac|ogg|oga|opus)$/i.test(name) ? 2 : 1)

export function buildShelf(files: LibraryFile[]): ShelfSong[] {
  const songs = new Map<string, ShelfSong>()
  for (const f of files) {
    if (f.name.startsWith('.') || isMade(f.path)) continue   // "._Song.mp3": macOS's own notes on a file
    const audio = AUDIO_EXT.test(f.name)
    if (!audio && !NOTES_EXT.test(f.name)) continue
    const title = cleanTitle(f.name)
    const key = `${homeOf(f.path)}/${title.normalize('NFC').toLowerCase()}`
    const song = songs.get(key) ?? { key, title, notes: null, audio: null, demo: isDemo(f.path) }
    if (audio) { if (!song.audio || audioRank(f.name) > audioRank(song.audio.name)) song.audio = f }
    else if (!song.notes || notesRank(f.name) > notesRank(song.notes.name)) song.notes = f
    songs.set(key, song)
  }
  return [...songs.values()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) || a.key.localeCompare(b.key))
}

/** Your own songs; the demo songs only until there are some */
export function shelfToShow(all: ShelfSong[]): ShelfSong[] {
  const own = all.filter(s => !s.demo)
  return own.length ? own : all
}
