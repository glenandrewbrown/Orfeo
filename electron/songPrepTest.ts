import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { createSongPrep, isSongTools } from './songPrep'
import { readSongParts } from './songStems'
import type { SongPrepNews } from '../src/types'

// Stands in for song_parts.py: what it does is decided by the recording's name
const FAKE = `
import { writeFileSync } from 'fs'
const [recording, out] = process.argv.slice(-2)
console.log(JSON.stringify({ at: 0.5 })); console.log('a model talking')
if (recording.includes('Long')) { console.log(JSON.stringify({ error: 'too-long' })); process.exit(3) }
if (recording.includes('Broken')) { console.error('Traceback'); process.exit(1) }
writeFileSync(out + '/vocals.flac', 'v'); writeFileSync(out + '/notes.mid', 'notes')
writeFileSync(out + '/about.json', JSON.stringify({ duration: 3, stems: [{ role: 'vocals', file: 'vocals.flac' }, ...(recording.includes('Hole') ? [{ role: 'bass', file: 'bass.flac' }] : [])] }))
process.exit(0)
`

export async function runSongPrepTest(): Promise<number> {
  console.group('[songPrep] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const lib = mkdtempSync(join(tmpdir(), 'orfeo-prep-')), tools = join(lib, 'tools'), script = join(lib, 'fake.mjs')
  const quiet = console.error
  try {
    mkdirSync(tools)
    writeFileSync(script, FAKE)
    check(!isSongTools(tools), 'an empty folder is not the Score Transcriber folder')
    const put = (name: string) => { writeFileSync(join(lib, name), 'x'); return join(lib, name) }
    const good = put('Song.flac'), long = put('Long.mp3'), broken = put('Broken.mp3'), hole = put('Hole.mp3'), own = put('Mine.mp3')
    put('Mine.mid')
    mkdirSync(join(lib, 'Orfeo', 'Stems', 'Kept'), { recursive: true })
    writeFileSync(join(lib, 'Orfeo', 'Stems', 'Kept', 'my own.wav'), 'mine')
    const kept = put('Kept.mp3')

    const news: SongPrepNews[] = []
    let finished!: () => void
    const all = new Promise<void>(r => { finished = r })
    const prep = createSongPrep({ tools: () => tools, script, command: () => process.execPath, news: n => { news.push(n); if (!n.songs.length) finished() } })
    console.error = () => {}
    prep.add([good, long, broken, hole, own, kept, good])
    check(prep.songs().length === 6, 'the same song asked for twice is made once')
    await all
    console.error = quiet

    const parts = await readSongParts(good)
    check(parts?.duration === 3 && parts.stems[0].role === 'vocals', 'a finished song is found by the simple view')
    check(readFileSync(join(lib, 'Song.mid'), 'utf8') === 'notes', 'its notes are beside it, under its name')
    check(readdirSync(join(lib, 'Orfeo', 'Stems', 'Song')).sort().join() === 'song.json,vocals.flac', 'nothing else is left in its folder')
    check(news.some(n => n.songs[0]?.state === 'working' && n.songs[0].at === 0.5 && n.songs[1]?.state === 'waiting'), 'says how far it is, and what waits')
    const why = (p: string) => news.find(n => n.failed?.path === p)?.failed?.why
    check(news.filter(n => n.ready).map(n => n.ready).join() === good && why(long) === 'too-long' && why(broken) === 'broken' && why(hole) === 'broken', 'one that fails is named, and the next goes on')
    check(!existsSync(join(lib, 'Long.mid')) && !existsSync(join(lib, 'Hole.mid')), 'a song that failed leaves no notes')
    check(why(own) === 'broken' && readFileSync(join(lib, 'Mine.mid'), 'utf8') === 'x', 'your own notes are never written over')
    check(why(kept) === 'broken' && existsSync(join(lib, 'Orfeo', 'Stems', 'Kept', 'my own.wav')), 'nor parts that were there')
    check(!existsSync(join(lib, 'Orfeo', 'Stems', '.getting-ready')), 'the working folder is gone')
  } finally { console.error = quiet; rmSync(lib, { recursive: true, force: true }) }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
