import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Midi } from '@tonejs/midi'
import { beginnerHands } from './beginnerHands'
import { splitForBeginner } from './splitForBeginner'
import { parseMidiBuffer } from '../utils/midiParser'
import { songPracticeState } from '../utils/practiceReadiness'
import { songKey } from '../utils/songIdentity'
import { prepareSong } from '../utils/prepareSong'

const bytesOf = (m: Midi): ArrayBuffer => { const u = m.toArray(); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer }

/** A tune over a slow bass, both on one piano track */
function onePianoTrack(): ArrayBuffer {
  const m = new Midi(), t = m.addTrack()
  for (let i = 0; i < 64; i++) t.addNote({ midi: 72 + [0, 2, 4, 5][i % 4], time: i * 0.5, duration: 0.45 })
  for (let i = 0; i < 16; i++) t.addNote({ midi: 41 + [0, 5, 7, 5][i % 4], time: i * 2, duration: 1.9 })
  return bytesOf(m)
}

export function runBeginnerHandsTest(): number {
  console.group('[beginnerHands] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }
  const stateOf = (m: any) => songPracticeState(m.tracks, { stavePairs: m._stavePairs ?? [], unchecked: !!m._handsUnchecked, approved: !!m._handsApproved })

  // ── which tracks, which hand ──
  const cant = { state: 'cant', reason: 'no-piano', pianos: 0 } as const
  check(beginnerHands({ state: 'check', left: 3, right: 2, passages: 9, split: false }, null, [], [])?.hands[3] === 'L', "the piano's two hands, checked or not")
  const one = beginnerHands({ state: 'one-hand', track: 1, hand: 'R' }, null, [], [])
  check(one?.onlyHand === 'R', 'one hand throughout: only that hand')
  check(beginnerHands(cant, { 0: 'R', 4: 'L' }, [], [])?.onlyHand === null, 'keyboard tracks, each its own hand')
  const band = [{ index: 0, isDrum: true, group: 'drums' }, { index: 1, group: 'bass' }, { index: 2, group: 'brass' }, { index: 3, group: 'strings' }]
  const parts = [[0, 900], [1, 400], [2, 300], [3, 20]].map(([index, n]) => ({ index, notes: Array(n) }))
  const tune = beginnerHands(cant, null, band, parts)
  check(JSON.stringify(tune) === '{"hands":{"2":"R"},"onlyHand":"R"}', `no keyboard: the busiest instrument that's no drum and no bass — got ${JSON.stringify(tune)}`)
  check(beginnerHands(cant, null, band.slice(0, 1), parts) === null, 'drums alone: nothing to play')
  check(beginnerHands(cant, null, band.slice(0, 2), parts)?.hands[1] === 'R', 'a bass line when there is nothing else')

  // ── one piano track into two hands, in memory ──
  const raw = onePianoTrack()
  const before = parseMidiBuffer(raw.slice(0), 'Tune.mid', '/lib/Tune.mid')
  const split = splitForBeginner(prepareSong(before, { skip: false, keepCountIn: false, correction: null }))
  const st = stateOf(split)
  check(st.state === 'check', `one piano track becomes two hands, still to be checked — got ${st.state}`)
  check(split.tracks.length === 2 && split.tracks.reduce((n, t) => n + t.notes.length, 0) === 80, 'no note lost, none added')
  if (st.state === 'check') {
    const lo = split.tracks.find(t => t.index === st.left)!, hi = split.tracks.find(t => t.index === st.right)!
    check(lo.notes.every(n => n.midi < 60) && hi.notes.every(n => n.midi >= 60), 'the bass to the left, the tune to the right')
  }
  check((split as any)._filePath === '/lib/Tune.mid' && songKey(split._origRaw!) === songKey(raw), 'still the same song: its file and its own bytes')
  check(Math.abs(split.duration - before.duration) < 0.01, 'as long as it was')
  check(splitForBeginner(split) === split, 'split already: left alone')

  // ── the songs that come with Orfeo ──
  const demo = 'public/Demo'
  if (existsSync(demo)) for (const name of readdirSync(demo, { recursive: true }) as string[]) {
    if (!/\.mid$/i.test(name)) continue
    const u = readFileSync(join(demo, name))
    const song = splitForBeginner(parseMidiBuffer(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer, name))
    const s = stateOf(song)
    console.log(`  ${name}: ${s.state}`)
    check(s.state !== 'prepare', `${name}: opens with its hands apart`)
  }

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
