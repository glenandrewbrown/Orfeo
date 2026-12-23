import { readdirSync, statSync, realpathSync } from 'fs'
import { join } from 'path'
import type { LibraryFile } from '../src/types'
import { NOTES_EXT, SONG_EXT, VIDEO_EXT } from '../src/utils/songFiles'

// ── Library scan — the recursive walk behind the Library folder picker.
// Follows symlinks: Dirent reports the entry's own type, never its target,
// so a linked .mid is neither a file nor a directory and would be skipped
// without the statSync below. Broken links are skipped silently, as
// unreadable directories are. ─────────────────────────────────────────────
export const scanMidiFolder = (folderPath: string): LibraryFile[] => scanFolder(folderPath, NOTES_EXT)

/** The same, recordings too (the simple view's song shelf) */
export const scanSongs = (folderPath: string): LibraryFile[] => scanFolder(folderPath, SONG_EXT)

/** What a folder being added holds: videos too, for their sound */
export const scanToAdd = (folderPath: string): LibraryFile[] => scanFolder(folderPath, new RegExp(`${SONG_EXT.source}|${VIDEO_EXT.source}`, 'i'))

function scanFolder(folderPath: string, wanted: RegExp): LibraryFile[] {
  // Directories already visited, by real path — a symlinked subfolder that
  // points back at an ancestor (or a symlink cycle) would otherwise recurse
  // forever. It also dedups a directory reached twice (real path and link):
  // its files are listed once, under the first path reached.
  const visited = new Set<string>()
  function scanDir(dir: string): LibraryFile[] {
    let real: string
    try { real = realpathSync(dir) } catch { return [] }
    if (visited.has(real)) return []
    visited.add(real)
    try {
      const results: LibraryFile[] = []
      const entries = readdirSync(dir, { withFileTypes: true })
      for (const e of entries) {
        let isDir = e.isDirectory()
        let isFile = e.isFile()
        if (e.isSymbolicLink()) {
          try {
            const st = statSync(join(dir, e.name))
            isDir  = st.isDirectory()
            isFile = st.isFile()
          } catch { continue }
        }
        if (isDir) {
          results.push(...scanDir(join(dir, e.name)))
        } else if (isFile && wanted.test(e.name)) {
          results.push({ name: e.name, path: join(dir, e.name) })
        }
      }
      return results
    } catch { return [] }
  }
  return scanDir(folderPath).sort((a, b) => a.name.localeCompare(b.name))
}

// Subfolder names one level below the Library folder, empty ones included.
// A linked folder counts as a folder, so it shows in the folder list and in
// "Move to folder" like any other; a broken link is left out.
export function listFolderNames(folderPath: string): string[] {
  try {
    return readdirSync(folderPath, { withFileTypes: true })
      .filter(e => {
        if (e.isDirectory()) return true
        if (!e.isSymbolicLink()) return false
        try { return statSync(join(folderPath, e.name)).isDirectory() } catch { return false }
      })
      .map(e => e.name)
  } catch { return [] }
}
