import { constants, statSync } from 'fs'
import { access, copyFile, mkdir } from 'fs/promises'
import { basename, extname, join, relative, isAbsolute, resolve } from 'path'
import { SONG_EXT } from '../src/utils/songFiles'
import { scanSongs } from './libraryScan'
import type { AddSongsResult } from '../src/types'

// ── Add songs (simple view) ──────────────────────────────────────────────────
// Whatever was picked or dropped, in one go: files, several files, whole
// folders. Each song is copied into the Library folder; the originals are never
// moved or changed, and nothing in the Library is ever overwritten.

// One go is a handful of songs or an album. Someone's whole music folder,
// dropped by mistake, would otherwise be copied file by file until the disk is full.
export const MOST_AT_ONCE = 100

const inside = (folder: string, path: string): boolean => {
  const r = relative(resolve(folder), resolve(path))
  return r !== '' && !r.startsWith('..') && !isAbsolute(r)
}

const exists = (path: string) => access(path).then(() => true, () => false)

// Where the song goes in the Library, or where it is already: the same song added
// twice has the same name and the same size
async function placeFor(source: string, library: string): Promise<{ path: string; had: boolean }> {
  const ext = extname(source), stem = basename(source, ext), size = statSync(source).size
  for (let n = 1; ; n++) {
    const path = join(library, n === 1 ? `${stem}${ext}` : `${stem} (${n})${ext}`)
    if (!(await exists(path))) return { path, had: false }
    if (statSync(path).size === size) return { path, had: true }
  }
}

export async function addSongs(paths: string[], library: string): Promise<AddSongsResult> {
  await mkdir(library, { recursive: true })
  const wanted: string[] = [], result: AddSongsResult = { added: [], had: [], cantUse: [], failed: [], left: 0 }
  for (const p of paths) {
    let folder: boolean
    try { folder = statSync(p).isDirectory() } catch { result.failed.push(basename(p)); continue }
    // a folder: the songs in it, and nothing said about the rest (covers, texts)
    if (folder) wanted.push(...scanSongs(p).filter(f => !f.name.startsWith('.')).map(f => f.path))
    else if (SONG_EXT.test(p)) wanted.push(p)
    else result.cantUse.push(basename(p))
  }
  for (const source of new Set(wanted)) {
    if (inside(library, source)) { result.had.push(source); continue }
    try {
      const { path, had } = await placeFor(source, library)
      if (had) { result.had.push(path); continue }
      if (result.added.length >= MOST_AT_ONCE) { result.left++; continue }
      // EXCL: a file that turned up in the meantime is never written over
      await copyFile(source, path, constants.COPYFILE_EXCL)
      result.added.push(path)
    } catch (e) {
      console.error('[Orfeo] could not add a song:', e)
      result.failed.push(basename(source))
    }
  }
  return result
}
