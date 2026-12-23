import { existsSync } from 'fs'
import { readFile } from 'fs/promises'
import { basename, dirname, join } from 'path'
import { readManifest, stemsFolderOf, type SongParts } from '../src/simple/songParts'

// ── A recording's separate parts (simple view), as src/simple/songParts.ts
// describes them. Only looks: whatever made the parts wrote song.json last. ──
export async function readSongParts(recordingPath: string): Promise<SongParts | null> {
  const folder = join(dirname(recordingPath), ...stemsFolderOf(basename(recordingPath)))
  let raw: unknown
  try { raw = JSON.parse(await readFile(join(folder, 'song.json'), 'utf8')) } catch { return null }
  const m = readManifest(raw)
  // made from another recording that had this one's name ("Song.mp3", then "Song.flac")
  if (!m || m.recording.normalize('NFC') !== basename(recordingPath).normalize('NFC')) return null
  const stems = m.stems.map(s => ({ role: s.role, path: join(folder, s.file) }))
  // a part gone missing: the rest would be the song with a hole in it
  if (!stems.every(s => existsSync(s.path))) return null
  return { duration: m.duration, stems, sync: m.sync ?? null }
}
