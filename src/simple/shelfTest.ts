import { buildShelf, cleanTitle, shelfToShow } from './shelf'

const f = (path: string) => ({ name: path.split(/[\\/]/).pop()!, path })

export function runShelfTest(): number {
  console.group('[shelf] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  check(cleanTitle('01 - My_Song.mp3') === 'My Song', 'track number and underscores go')
  check(cleanTitle('03. Waltz.m4a') === 'Waltz', 'track number with a dot goes')
  check(cleanTitle('99 Red Balloons.mp3') === '99 Red Balloons', 'a number that is part of the name stays')
  check(cleanTitle('1999.mp3') === '1999' && cleanTitle('7.mid') === '7', 'a name that is only a number stays')
  check(cleanTitle('Song_ORFEO_v3.mid') === 'Song', "Orfeo's version ending goes")

  const one = (paths: string[]) => { const s = buildShelf(paths.map(f)); return s.length === 1 ? s[0] : null }
  const both = one(['/lib/Song.mp3', '/lib/Song.mid'])
  check(!!both && both.audio?.name === 'Song.mp3' && both.notes?.name === 'Song.mid', 'a recording and its notes share a tile')
  check(one(['/lib/01 - Song.mp3', '/lib/song.musicxml'])?.notes?.name === 'song.musicxml', 'track number and capitals make no difference')
  const only = one(['/lib/Song.m4a'])
  check(!!only && only.notes === null, 'a recording alone is a tile without notes')
  check(one(['/lib/Song.mid', '/lib/Orfeo/Song_ORFEO_v2.mid', '/lib/Orfeo/Song_ORFEO_v10.mid'])?.notes?.name === 'Song_ORFEO_v10.mid', 'the newest version is opened (10 after 2)')
  check(one(['/lib/Song.mxl', '/lib/Orfeo/Song_ORFEO_IMPORTED.mid'])?.notes?.name === 'Song.mxl', 'a score before its converted copy')
  check(one(['/lib/Song.wav', '/lib/Song.mp3'])?.audio?.name === 'Song.mp3', 'the lighter recording')
  check(one(['C:\\Lib\\Song.mp3', 'C:\\Lib\\Orfeo\\Song_ORFEO_v1.mid'])?.notes?.path.endsWith('_v1.mid') ?? false, 'Windows paths')

  check(buildShelf(['/lib/A/Intro.mid', '/lib/B/Intro.mid'].map(f)).length === 2, 'the same name in two folders is two songs')
  check(buildShelf(['/lib/Orfeo/Exports/Song.mp3', '/lib/Orfeo/Stems/Song/drums.wav', '/lib/._Song.mp3', '/lib/notes.txt'].map(f)).length === 0, 'exports, separate parts, hidden and other files are no songs')
  check(buildShelf(['/lib/b 10.mid', '/lib/b 2.mid', '/lib/A.mid'].map(f)).map(s => s.title).join() === 'A,b 2,b 10', 'in order of name, numbers as numbers')

  const demo = buildShelf(['/lib/Demo/Joplin.mid'].map(f))
  check(shelfToShow(demo).length === 1, 'demo songs while there is nothing else')
  check(shelfToShow(buildShelf(['/lib/Demo/Joplin.mid', '/lib/Mine.mp3'].map(f))).map(s => s.title).join() === 'Mine', 'your own songs take their place')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
