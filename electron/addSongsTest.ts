import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { addSongs, MOST_AT_ONCE } from './addSongs'

export async function runAddSongsTest(): Promise<number> {
  console.group('[addSongs] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const root = join(tmpdir(), `orfeo-add-songs-test-${process.pid}-${Date.now()}`)
  const from = join(root, 'from'), lib = join(root, 'lib')
  mkdirSync(join(from, 'album', 'disc 2'), { recursive: true })
  const put = (path: string, text = path) => { writeFileSync(join(from, path), text); return join(from, path) }
  try {
    const mp3 = put('Song.mp3'), mid = put('Song.mid'), txt = put('words.txt')
    put('album/One.m4a'); put('album/disc 2/Two.musicxml'); put('album/cover.jpg'); put('album/._One.m4a')

    const r = await addSongs([mp3, mid, txt, join(from, 'album'), join(from, 'not there.mp3')], lib)
    check(readdirSync(lib).sort().join() === 'One.m4a,Song.mid,Song.mp3,Two.musicxml', `files and a whole folder in one go — got ${readdirSync(lib).sort().join()}`)
    check(r.added.length === 4 && r.added.every(p => existsSync(p)), 'says where each one went')
    check(r.cantUse.join() === 'words.txt', 'a picked file that is no song is named; those in a folder are not')
    check(r.failed.join() === 'not there.mp3', 'a file that is gone is named, and stops nothing')
    check(existsSync(mp3), 'the original stays where it was')

    const again = await addSongs([mp3], lib)
    check(again.added.length === 0 && again.had.length === 1 && readdirSync(lib).length === 4, 'the same song twice is one song')

    mkdirSync(join(from, 'other'))
    const other = await addSongs([put('other/Song.mp3', 'another recording altogether')], lib)
    check(other.added[0] === join(lib, 'Song (2).mp3') && readFileSync(join(lib, 'Song.mp3'), 'utf8') === 'Song.mp3', 'another song of that name is kept beside it, nothing written over')

    const own = await addSongs([join(lib, 'One.m4a')], lib)
    check(own.had.length === 1 && own.added.length === 0, 'a song from the Library itself is not copied')

    // a video: its sound only (what takes it out is ffmpeg, stood in for here)
    const sound = async (video: string, out: string) => { if (video.includes('silent')) throw new Error('no sound'); writeFileSync(out, 'the sound') }
    const films = await addSongs([put('Film.mp4'), put('silent.mov')], join(root, 'lib3'), sound)
    check(readdirSync(join(root, 'lib3')).join() === 'Film.flac' && films.added.length === 1, `a video is kept as its sound — got ${readdirSync(join(root, 'lib3')).join()}`)
    check(films.noSound.join() === 'silent.mov' && films.failed.length === 0, 'a video without sound is named')
    const filmAgain = await addSongs([join(from, 'Film.mp4')], join(root, 'lib3'), sound)
    check(filmAgain.had.length === 1 && readdirSync(join(root, 'lib3')).length === 1, 'the same video twice is one song')

    mkdirSync(join(from, 'huge'))
    for (let i = 0; i < MOST_AT_ONCE + 5; i++) put(`huge/n${i}.mid`)
    const huge = await addSongs([join(from, 'huge')], join(root, 'lib2'))
    check(huge.added.length === MOST_AT_ONCE && huge.left === 5, `at most ${MOST_AT_ONCE} at once, and says how many are left`)
    const rest = await addSongs([join(from, 'huge')], join(root, 'lib2'))
    check(rest.added.length === 5 && rest.had.length === MOST_AT_ONCE && rest.left === 0, 'adding the folder again brings the rest')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
