import { spawn, type ChildProcess } from 'child_process'
import { constants, existsSync } from 'fs'
import { copyFile, mkdir, readFile, rename, rm, rmdir, writeFile } from 'fs/promises'
import { constants as os, setPriority } from 'os'
import { basename, delimiter, dirname, join } from 'path'
import { createInterface } from 'readline'
import { readManifest, stemsFolderOf, type SongManifest } from '../src/simple/songParts'
import type { SongPrep, SongPrepNews } from '../src/types'
import { PROGRAM_DIRS } from './videoSound'

// ── A recording taken apart, and its notes found (simple view) ───────────────
// The listening is done by the Score Transcriber folder, a set of Python tools
// and models (about 6 GB) that isn't part of Orfeo: without it a recording is a
// song to listen to. tools/song-parts/song_parts.py runs there and leaves the
// parts in a folder of their own; only a finished song is put in its place, as
// docs/PREPARED-SONGS.md describes it. One song at a time: each keeps the
// computer busy for a few minutes.

const pythonIn = (tools: string) => process.platform === 'win32' ? join(tools, '.venv', 'Scripts', 'python.exe') : join(tools, '.venv', 'bin', 'python')
export const isSongTools = (folder: string): boolean => existsSync(pythonIn(folder)) && existsSync(join(folder, 'transcribe_score.py'))

export type Why = NonNullable<SongPrepNews['failed']>['why']
class Failed extends Error { constructor(public why: Why, message: string) { super(message) } }

export interface SongPrepOptions {
  /** the Score Transcriber folder, or null when there is none */
  tools: () => string | null
  /** song_parts.py */
  script: string
  news: (n: SongPrepNews) => void
  /** what runs the script (a test stands in for Python) */
  command?: (tools: string) => string
}

export function createSongPrep(o: SongPrepOptions) {
  const queue: SongPrep[] = []
  let child: ChildProcess | null = null, busy = false, closed = false
  const songs = () => queue.map(s => ({ ...s }))

  function takeApart(tools: string, song: SongPrep, work: string): Promise<void> {
    return new Promise((done, fail) => {
      child = spawn(o.command?.(tools) ?? pythonIn(tools), [o.script, '--with-orfeo', '--tools', tools, song.path, work], {
        cwd: tools, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
        // its Python files belong to someone else: nothing is written beside them
        env: { ...process.env, PATH: [process.env.PATH, ...PROGRAM_DIRS].filter(Boolean).join(delimiter), PYTHONDONTWRITEBYTECODE: '1', PYTHONWARNINGS: 'ignore' },
      })
      // playing a song meanwhile comes first
      try { if (child.pid) setPriority(child.pid, os.priority.PRIORITY_BELOW_NORMAL) } catch { /* it runs all the same */ }
      let why: Why = 'broken', last = ''
      createInterface({ input: child.stdout! }).on('line', line => {
        try {
          const said = JSON.parse(line)
          if (typeof said.at === 'number') { song.at = Math.min(1, Math.max(song.at, said.at)); o.news({ songs: songs() }) }
          if (said.error === 'too-long' || said.error === 'silent') why = said.error
        } catch { /* not for Orfeo */ }
      })
      child.stderr!.on('data', d => { last = (last + d).slice(-4000) })
      child.on('error', e => fail(new Failed('broken', e.message)))
      child.on('close', code => { child = null; code === 0 ? done() : fail(new Failed(why, `ended with ${code}\n${last}`)) })
    })
  }

  async function make(song: SongPrep): Promise<void> {
    const tools = o.tools()
    if (!tools) throw new Failed('broken', 'the Score Transcriber folder is gone')
    const recording = basename(song.path), home = dirname(song.path), stem = recording.replace(/\.[^.]+$/, '')
    const place = join(home, ...stemsFolderOf(recording)), notes = join(home, `${stem}.mid`)
    // notes or parts somebody else made are never written over
    await rmdir(place).catch(() => {})
    if (existsSync(notes) || existsSync(place)) throw new Failed('broken', `there already: ${existsSync(notes) ? notes : place}`)
    const work = join(home, 'Orfeo', 'Stems', '.getting-ready')
    await rm(work, { recursive: true, force: true })
    await mkdir(work, { recursive: true })
    try {
      await takeApart(tools, song, work)
      const about = JSON.parse(await readFile(join(work, 'about.json'), 'utf8'))
      const manifest: SongManifest = { orfeoSong: 1, recording, notes: `${stem}.mid`, duration: about.duration, stems: about.stems }
      if (!readManifest(manifest) || !manifest.stems.every(s => existsSync(join(work, s.file)))) throw new Failed('broken', 'parts missing')
      await writeFile(join(work, 'song.json'), JSON.stringify(manifest, null, 2))
      await copyFile(join(work, 'notes.mid'), notes, constants.COPYFILE_EXCL)
      await rm(join(work, 'about.json')); await rm(join(work, 'notes.mid'))
      // the whole folder at once, song.json in it: there is no half-finished song to be found
      await rename(work, place)
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  }

  async function run(): Promise<void> {
    if (busy) return
    busy = true
    for (let song = queue[0]; song && !closed; song = queue[0]) {
      song.state = 'working'
      o.news({ songs: songs() })
      let end: Partial<SongPrepNews>
      try { await make(song); end = { ready: song.path } } catch (e) {
        if (closed) break
        console.error('[Orfeo] a recording could not be taken apart:', song.path, e)
        end = { failed: { path: song.path, why: e instanceof Failed ? e.why : 'broken' } }
      }
      queue.shift()
      o.news({ songs: songs(), ...end })
    }
    busy = false
  }

  return {
    add(paths: string[]): void {
      if (!o.tools()) return
      for (const path of paths) if (!queue.some(s => s.path === path)) queue.push({ path, state: 'waiting', at: 0 })
      o.news({ songs: songs() })
      void run()
    },
    songs,
    close(): void { closed = true; child?.kill() },
  }
}
