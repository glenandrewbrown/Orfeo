import { create } from 'zustand'
import type { AddSongsResult, LibraryFile, ParsedMidi } from '../types'
import { libraryRestored, useStore } from '../store'
import { enterPractice, leavePractice, setSpeedPercent, usePractice } from '../practice/practiceMode'
import { useWaiting } from '../practice/listen'
import { base64ToBytes, getCachePath, resolveToMidiBase64 } from '../utils/foreignFormatImport'
import { parseMidiBuffer } from '../utils/midiParser'
import { prepareSong } from '../utils/prepareSong'
import { detectKeyFromTracks, parseKeySignature } from '../utils/keyDetection'
import { confirmSongAway } from '../utils/unsavedPrompt'
import { t } from '../utils/i18n'
import { assignPictures } from './pictures'
import { buildShelf, shelfToShow, type ShelfSong } from './shelf'
import { closePlayAlong, findRecording, restorePlayAlong, setLevel, setSource, songIsIn, startRecording } from './playAlong'
import type { Level } from './levels'
import { getReady, useSongPrep } from './songPrep'

// ── The simple view ──────────────────────────────────────────────────────────
// Orfeo for young beginners: a shelf of songs, each with a picture, and one
// tap to play. Three places: the songs, playing (falling notes or sheet music,
// built on practice mode), and listening (a song that is only a recording).
// The full Orfeo is one menu away, exactly as it was.

/** Slow, middle, the song's own speed */
export const SPEEDS = [50, 75, 100] as const
export type Speed = typeof SPEEDS[number]

interface SimpleUi {
  at: 'songs' | 'play' | 'listen'
  song: ShelfSong | null
  /** the Library's songs, recordings included; null: not read yet */
  files: LibraryFile[] | null
  /** a picture for every song, kept from start to start (pictures.ts) */
  pictures: Record<string, number>
  speed: Speed
  /** the song being opened, by its key */
  opening: string | null
  adding: boolean
  /** songs just added, by their key: shown with a ring until the shelf is left */
  fresh: string[]
  /** what just happened, in a line */
  said: string | null
}
export const useSimple = create<SimpleUi>(() => ({
  at: 'songs', song: null, files: null, pictures: {}, speed: 100, opening: null, adding: false, fresh: [], said: null,
}))

const keep = (data: Record<string, unknown>) => { window.electronAPI?.setPrefs?.(data)?.catch?.(() => {}) }

// Read at once, not with the rest of the settings half a second in: the full
// Orfeo would show first otherwise
const ready: Promise<void> = (async () => {
  try {
    const p = await window.electronAPI?.getPrefs?.()
    if (p?.simplePictures && typeof p.simplePictures === 'object') useSimple.setState({ pictures: p.simplePictures })
    if (SPEEDS.includes(p?.simpleSpeed)) useSimple.setState({ speed: p!.simpleSpeed })
    restorePlayAlong(p)
    if (p?.simpleView === true) useStore.setState({ simpleView: true })
  } catch { /* no settings yet: a first start */ }
})()

// ── The shelf ────────────────────────────────────────────────────────────────
/** Reads the Library again (also when the window is come back to: a song may
 *  have been put into the folder, or taken out) */
export async function readShelf(): Promise<void> {
  await Promise.all([ready, libraryRestored])
  const { libraryFolder, demoFiles } = useStore.getState()
  const own = libraryFolder ? await window.electronAPI.listSongs(libraryFolder) : []
  const files = [...own, ...demoFiles]
  const pictures = assignPictures(shelfToShow(buildShelf(files)).map(s => s.key), useSimple.getState().pictures)
  if (pictures !== useSimple.getState().pictures) keep({ simplePictures: pictures })
  useSimple.setState({ files, pictures })
}

/** What to say once songs were added; null when the shelf says it all by itself */
export function addedWords(r: AddSongsResult): string | null {
  const lines: string[] = []
  if (!r.added.length && r.had.length) lines.push(t`Already on your shelf.`)
  if (r.left) lines.push(t`${r.added.length} songs added. Add the folder again for ${r.left} more.`)
  if (r.cantUse.length) lines.push(t`Orfeo can't play ${r.cantUse.slice(0, 3).join(', ')}. Try an MP3, M4A, WAV or MIDI file.`)
  if (r.noSound.length) lines.push(t`Couldn't get the sound out of ${r.noSound.slice(0, 3).join(', ')}.`)
  if (r.failed.length) lines.push(t`Couldn't copy ${r.failed.slice(0, 3).join(', ')}. Check that the file is still there, then add it again.`)
  return lines.length ? lines.join(' ') : null
}

let saidTimer: ReturnType<typeof setTimeout> | null = null
export function say(words: string | null): void {
  if (saidTimer) clearTimeout(saidTimer)
  useSimple.setState({ said: words })
  if (words) saidTimer = setTimeout(() => useSimple.setState({ said: null }), 7000)
}

/** Add songs: the ones dropped, or picked in the file window */
export async function addSongs(dropped?: string[]): Promise<void> {
  if (useSimple.getState().adding) return
  const paths = dropped ?? await window.electronAPI.pickSongs()
  if (!paths.length) return
  useSimple.setState({ adding: true })
  try {
    const r = await window.electronAPI.addSongs(paths)
    useStore.getState().setLibraryFolderAndFiles(r.libraryFolder, await window.electronAPI.scanMidiFolder(r.libraryFolder))
    await readShelf()
    const here = new Set([...r.added, ...r.had])
    const fresh = buildShelf(useSimple.getState().files ?? []).filter(s => here.has(s.notes?.path ?? '') || here.has(s.audio?.path ?? ''))
    useSimple.setState({ fresh: fresh.map(s => s.key) })
    say(addedWords(r))
    // a recording on its own: its notes are made straight away
    if (useSongPrep.getState().able) getReady(fresh)
  } catch (e) {
    console.error('[Orfeo] adding songs failed:', e)
    say(t`Those songs couldn't be added. Check that the disk isn't full, then try again.`)
  } finally {
    useSimple.setState({ adding: false })
  }
}

// ── A song ───────────────────────────────────────────────────────────────────
/** The notes as they came. With the real recording playing too, the empty bars at
 *  the start stay: they're the recording's own beginning. */
async function readNotes(file: LibraryFile, withRecording: boolean): Promise<ParsedMidi | null> {
  const s = useStore.getState()
  const loaded = await window.electronAPI.loadMidiFromPath(file.path)
  if (!loaded) return null
  // A score is turned into MIDI, and the copy kept in the Library's Orfeo folder,
  // as "Save as MID" does in the full Orfeo; nobody is asked about it here
  const midi = await resolveToMidiBase64(file.path, loaded.base64, s.libraryFolder)
  if (midi.isPendingSave && s.libraryFolder) {
    await window.electronAPI.writeCachedImport(getCachePath(file.path, s.libraryFolder), midi.base64).catch(() => {})
  }
  const song = parseMidiBuffer(base64ToBytes(midi.base64).buffer as ArrayBuffer, file.name, file.path, { rhMaxFingers: s.rhMaxFingers, lhMaxFingers: s.lhMaxFingers })
  return prepareSong(song, { skip: s.skipEmptyBars && !withRecording, keepCountIn: s.keepDrumCountIn, correction: null })
}

/** The notes into the store, and practice mode on them */
function putSong(midi: ParsedMidi): void {
  useStore.getState().setMidi(midi)
  const written = (midi as any)._keySignature
  useStore.getState().setDetectedKey(written != null ? parseKeySignature(written.key, written.scale) : detectKeyFromTracks(midi.tracks))
  if (!usePractice.getState().active) enterPractice(true)
  setSpeedPercent(useSimple.getState().speed)
  songIsIn()
}

function closeSong(): void {
  leavePractice()
  if (useStore.getState().midi) useStore.getState().setMidi(null)
  closePlayAlong()
}

/** Tune, Easy or Full: the song goes on from where it was */
export function chooseLevel(level: Level): void {
  setLevel(level, midi => {
    const { currentTime, playbackState } = useStore.getState()
    const going = playbackState === 'playing' || useWaiting.getState().holding
    if (going) useStore.setState({ playbackState: 'paused' })
    putSong(midi)
    useStore.setState({ currentTime })
    if (going) setTimeout(() => { if (useStore.getState().midi === midi) useStore.setState({ playbackState: 'playing' }) }, 60)
  })
}

let wanted = 0   // two quick taps: the last one counts
export async function openSong(song: ShelfSong, how: 'play' | 'listen' = song.notes ? 'play' : 'listen'): Promise<void> {
  if (useSimple.getState().opening === song.key) return   // pressed again while it opens
  const me = ++wanted
  say(null)
  if (how === 'listen') { closeSong(); useSimple.setState({ at: 'listen', song, opening: null, fresh: [] }); return }
  useSimple.setState({ opening: song.key })
  try {
    const recording = await findRecording(song)
    const notes = await readNotes(song.notes!, !!recording)
    if (me !== wanted) return
    if (!notes) throw new Error('unreadable')
    closeSong()
    putSong(setSource(notes, recording))
    startRecording()
    useSimple.setState({ at: 'play', song, fresh: [] })
  } catch (e) {
    if (me !== wanted) return
    console.error('[Orfeo] could not open a song:', e)
    closeSong()
    say(t`"${song.title}" won't open. The file may be damaged: try adding it again.`)
  } finally {
    if (me === wanted) useSimple.setState({ opening: null })
  }
}

export function backToSongs(): void {
  wanted++
  closeSong()
  useSimple.setState({ at: 'songs', song: null, opening: null })
}

export function setSpeed(speed: Speed): void {
  useSimple.setState({ speed })
  keep({ simpleSpeed: speed })
  if (useSimple.getState().at === 'play') setSpeedPercent(speed)
}

// ── In and out ───────────────────────────────────────────────────────────────
export async function enterSimpleView(): Promise<void> {
  const s = useStore.getState()
  if (s.simpleView) return
  if (!(await confirmSongAway(t`Save your changes before opening the simple view?`))) return
  closeSong()
  s.closeSettingsWindow()
  s.setChordExplorerOpen(false)
  s.setScaleExplorerOpen(false)
  s.setMixerOpen(false)
  s.setMidiEditorOpen(false)
  if (s.presentationMode) s.setPresentationMode(false)
  useSimple.setState({ at: 'songs', song: null, fresh: [], said: null })
  s.setPendingImportedFile(null)
  s.setSimpleView(true)
}
export function leaveSimpleView(): void {
  backToSongs()
  useStore.getState().setSimpleView(false)
}
