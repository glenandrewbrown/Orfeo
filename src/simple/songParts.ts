// ── A prepared song: the real recording, taken apart ─────────────────────────
// What the simple view needs to play along to the real song: its separate parts
// (the singer, the piano, the band) and how its time runs against the notes'.
// On disk, for a recording "Song.flac" in the Library:
//
//   Song.flac                       the recording, never changed
//   Song.mid                        its notes
//   Orfeo/Stems/Song/vocals.flac    one file per part, each as long as the
//                    piano.flac …   recording and starting where it starts
//   Orfeo/Stems/Song/song.json      what's there; written last, so a folder
//                                   without it isn't finished
//
// Time is seconds from the recording's first sample. Notes made from the
// recording carry its time already; notes that came from elsewhere have `sync`.
// The full description is in docs/PREPARED-SONGS.md. Pure: no files, no store.

export const STEM_ROLES = ['vocals', 'piano', 'drums', 'bass', 'guitar', 'other'] as const
export type StemRole = typeof STEM_ROLES[number]
/** a pair: this moment in the notes is that moment in the recording */
export type SyncPoint = [notes: number, recording: number]

export interface SongManifest {
  orfeoSong: 1
  /** the recording's file name, beside the Orfeo folder */
  recording: string
  /** the notes' file name, beside the recording */
  notes?: string
  /** the recording's length in seconds */
  duration: number
  stems: { role: StemRole; file: string }[]
  /** only for notes that weren't made from this recording */
  sync?: SyncPoint[]
}
/** The same with each part's whole path, as the main process hands it over */
export interface SongParts { duration: number; stems: { role: StemRole; path: string }[]; sync: SyncPoint[] | null }

const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
// a file in its own folder, never a way out of it
const isPlainName = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && !/[\\/]/.test(s) && s !== '.' && s !== '..'

/** Pairs that go forward in both, or null */
export function readSync(raw: unknown): SyncPoint[] | null {
  if (!Array.isArray(raw) || raw.length < 1) return null
  const out: SyncPoint[] = []
  for (const p of raw) {
    if (!Array.isArray(p) || !isNumber(p[0]) || !isNumber(p[1])) return null
    const last = out[out.length - 1]
    if (last && (p[0] <= last[0] || p[1] <= last[1])) return null
    out.push([p[0], p[1]])
  }
  return out
}

/** song.json as read from disk, or null when it isn't one (or a later kind) */
export function readManifest(raw: unknown): SongManifest | null {
  const m = raw as Partial<SongManifest> | null
  if (!m || typeof m !== 'object' || m.orfeoSong !== 1 || !isPlainName(m.recording) || !isNumber(m.duration) || m.duration <= 0 || !Array.isArray(m.stems)) return null
  const stems: SongManifest['stems'] = []
  for (const s of m.stems) {
    if (!s || !STEM_ROLES.includes(s.role) || !isPlainName(s.file) || stems.some(x => x.role === s.role)) return null
    stems.push({ role: s.role, file: s.file })
  }
  const sync = m.sync === undefined ? null : readSync(m.sync)
  if (m.sync !== undefined && !sync) return null
  return { orfeoSong: 1, recording: m.recording, ...(isPlainName(m.notes) ? { notes: m.notes } : {}), duration: m.duration, stems, ...(sync ? { sync } : {}) }
}

/** Where a recording's parts are kept: its folder, then this */
export const stemsFolderOf = (recordingName: string): string[] => ['Orfeo', 'Stems', recordingName.replace(/\.[^.]+$/, '')]

// ── The two clocks ───────────────────────────────────────────────────────────
/** The moment in the recording for a moment in the notes. Between two pairs it
 *  runs evenly; before the first and after the last, on at the pace beside it. */
export function recordingTime(notes: number, sync: SyncPoint[] | null): number {
  if (!sync?.length) return notes
  if (sync.length === 1) return notes + sync[0][1] - sync[0][0]
  let i = 0
  while (i < sync.length - 2 && notes >= sync[i + 1][0]) i++
  const [a, b] = [sync[i], sync[i + 1]]
  return a[1] + (notes - a[0]) * (b[1] - a[1]) / (b[0] - a[0])
}
/** The other way round */
export const notesTime = (recording: number, sync: SyncPoint[] | null): number =>
  recordingTime(recording, sync && sync.map(([n, r]): SyncPoint => [r, n]))
/** Every pair moved by `by` seconds of the recording (nudged by hand) */
export const nudged = (sync: SyncPoint[] | null, by: number): SyncPoint[] | null =>
  !by ? sync : (sync?.length ? sync : [[0, 0]] as SyncPoint[]).map(([n, r]): SyncPoint => [n, r + by])
