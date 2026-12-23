import { nudged, notesTime, readManifest, recordingTime, stemsFolderOf, type SyncPoint } from './songParts'

export function runSongPartsTest(): number {
  console.group('[songParts] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

  const good = { orfeoSong: 1, recording: 'Song.flac', notes: 'Song.mid', duration: 120.5, stems: [{ role: 'vocals', file: 'vocals.flac' }, { role: 'drums', file: 'drums.flac' }] }
  check(readManifest(good)?.stems.length === 2 && readManifest(good)?.sync === undefined, 'a prepared song is read')
  check(readManifest({ ...good, madeWith: 'something' })?.duration === 120.5, 'anything more in it is no problem')
  check(readManifest({ ...good, orfeoSong: 2 }) === null, 'a later kind is left alone')
  check(readManifest({ ...good, stems: [{ role: 'vocals', file: '../../secret.flac' }] }) === null, 'a part outside its own folder is refused')
  check(readManifest({ ...good, stems: [{ role: 'kazoo', file: 'kazoo.flac' }] }) === null, 'a part Orfeo has no name for is refused')
  check(readManifest({ ...good, stems: [good.stems[0], good.stems[0]] }) === null, 'the same part twice is refused')
  check(readManifest({ ...good, duration: 0 }) === null && readManifest(null) === null && readManifest('x') === null, 'no length, or no song at all')
  check(readManifest({ ...good, sync: [[0, 1], [10, 11]] })?.sync?.length === 2, 'the two clocks are read')
  check(readManifest({ ...good, sync: [[0, 1], [10, 0.5]] }) === null, 'time never runs backwards')

  check(stemsFolderOf('01. My Song.live.flac').join('/') === 'Orfeo/Stems/01. My Song.live', 'the folder has the name of the recording')

  check(recordingTime(12.3, null) === 12.3, 'notes made from the recording: one clock')
  const one: SyncPoint[] = [[0, 2]]
  check(recordingTime(5, one) === 7 && notesTime(7, one) === 5, 'one pair: a start further on')
  const sync: SyncPoint[] = [[0, 1], [10, 21], [20, 26]]
  check(recordingTime(5, sync) === 11 && recordingTime(15, sync) === 23.5, 'between two pairs')
  check(recordingTime(-1, sync) === -1 && recordingTime(24, sync) === 28, 'before the first and after the last')
  check([-2, 0, 3, 10, 14.5, 31].every(t => near(notesTime(recordingTime(t, sync), sync), t)), 'there and back again')
  check(recordingTime(5, nudged(null, 0.25)) === 5.25 && recordingTime(5, nudged(sync, -1)) === 10 && nudged(sync, 0) === sync, 'nudged by hand')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
