import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { readSongParts } from './songStems'

export async function runSongStemsTest(): Promise<number> {
  console.group('[songStems] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const library = mkdtempSync(join(tmpdir(), 'orfeo-stems-'))
  try {
    const song = join(library, 'Song.flac'), folder = join(library, 'Orfeo', 'Stems', 'Song')
    writeFileSync(song, 'x')
    check(await readSongParts(song) === null, 'a recording on its own')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'vocals.flac'), 'x')
    check(await readSongParts(song) === null, 'still being made: no song.json yet')
    const about = { orfeoSong: 1, recording: 'Song.flac', duration: 3, stems: [{ role: 'vocals', file: 'vocals.flac' }] }
    writeFileSync(join(folder, 'song.json'), JSON.stringify(about))
    const parts = await readSongParts(song)
    check(parts?.stems[0].path === join(folder, 'vocals.flac') && parts.duration === 3 && parts.sync === null, 'finished: every part with its whole path')
    check(await readSongParts(join(library, 'Song.mp3')) === null, 'parts of another recording with the same name')
    writeFileSync(join(folder, 'song.json'), JSON.stringify({ ...about, stems: [...about.stems, { role: 'bass', file: 'bass.flac' }] }))
    check(await readSongParts(song) === null, 'a part gone missing')
    writeFileSync(join(folder, 'song.json'), '{"orfeoSong":1,')
    check(await readSongParts(song) === null, 'a song.json cut short')
  } finally { rmSync(library, { recursive: true, force: true }) }
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
