import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'
import { promisify } from 'util'

// ── The sound of a video (simple view) ───────────────────────────────────────
// Orfeo has no video tools of its own. ffmpeg reads every kind; a Mac without it
// has afconvert, which reads MP4 and MOV. A program started from the Dock doesn't
// get the terminal's PATH, so Homebrew's folders are looked in by name.
const run = promisify(execFile)
export const PROGRAM_DIRS = process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']
const find = (name: string): string => PROGRAM_DIRS.map(d => join(d, name)).find(existsSync) ?? name

/** Writes the video's sound to `out` (FLAC). Throws when it has none, or nothing here can read it. */
export async function soundOf(video: string, out: string): Promise<void> {
  try {
    await run(find('ffmpeg'), ['-nostdin', '-v', 'error', '-y', '-i', video, '-map', '0:a:0', '-vn', '-c:a', 'flac', '-sample_fmt', 's16', out])
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT' || process.platform !== 'darwin') throw e
    await run('/usr/bin/afconvert', ['-f', 'flac', '-d', 'flac', video, out])
  }
}
