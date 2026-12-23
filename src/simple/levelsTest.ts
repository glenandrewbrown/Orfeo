import { readFileSync } from 'fs'
import { Midi } from '@tonejs/midi'
import { parseMidiBuffer } from '../utils/midiParser'
import { calm, LEVELS, lowNotes, songAtLevel, type Level } from './levels'
import type { ParsedMidi } from '../types'

const asBuffer = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer

/** A pop song as it comes out of a recording: a singer with slides, a piano (or none), bass and drums */
function pop(o: { piano?: 'chords' | 'a few'; singer?: string } = {}): ParsedMidi {
  const m = new Midi()
  m.header.setTempo(120)
  m.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] }); m.header.update()
  const add = (name: string, program: number, notes: [number, number, number][], channel: number) => {
    const t = m.addTrack(); t.name = name; t.channel = channel; t.instrument.number = program
    for (const [midi, time, duration] of notes) t.addNote({ midi, time, duration, velocity: 0.7 })
  }
  const roots = [48, 45, 41, 43], song: [number, number, number][] = [], bass: [number, number, number][] = [], piano: [number, number, number][] = [], drums: [number, number, number][] = []
  for (let bar = 0; bar < 32; bar++) {
    const at = bar * 2, root = roots[bar % 4]
    ;[64, 67, 65, 64].forEach((k, i) => {
      // every other note is slid into from below
      if (i % 2) song.push([k - 1, at + i * 0.5, 0.06], [k, at + i * 0.5 + 0.06, 0.4]); else song.push([k, at + i * 0.5, 0.45])
    })
    for (let i = 0; i < 4; i++) { bass.push([root - 12, at + i * 0.5, 0.4]); drums.push([36, at + i * 0.5, 0.1]) }
    if (o.piano === 'chords' || (o.piano === 'a few' && bar % 16 === 0)) for (const k of [0, 4, 7, 12]) piano.push([root + k, at, 0.9], [root + k, at + 1, 0.9])
  }
  add(o.singer ?? 'Vocals', 52, song, 0)
  if (piano.length) add('Piano', 0, piano, 1)
  add('Bass', 33, bass, 2)
  add('Drums', 0, drums, 9)
  return parseMidiBuffer(asBuffer(m.toArray()), 'pop.mid', '')
}
const part = (s: ParsedMidi, hand: 'L' | 'R') => s.tracks.filter(t => s._beginnerHands?.[t.index] === hand).flatMap(t => t.notes)
const together = (ns: { time: number }[]) => ns.filter((n, i) => i && Math.abs(n.time - ns[i - 1].time) < 0.02).length

export function runLevelsTest(): number {
  console.group('[levels] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  // ── the tune: the singer's line, without the slides, where it was ──
  const song = pop({ piano: 'chords' })
  const tune = songAtLevel(song, 'tune')
  const right = part(tune, 'R')
  check(right.length === 128 && part(tune, 'L').length === 0, `the tune: one note per note sung, right hand only — ${right.length}`)
  check([64, 67, 65, 64].every((k, i) => right[i].midi % 12 === k % 12), `the notes sung, not the slides into them — ${right.slice(0, 4).map(n => n.midi)}`)
  check(right.every((n, i) => Math.abs(n.time - i * 0.5) < 0.07), 'each where it was sung')
  check(new Set(right.map((n, i) => n.midi - [64, 67, 65, 64][i % 4])).size === 1, 'moved by whole octaves at most')

  // ── easy: single low notes under it ──
  const easy = songAtLevel(song, 'easy'), left = part(easy, 'L')
  check(part(easy, 'R').length === 128 && left.length >= 32 && left.length <= 64, `easy: a low note or two a bar — ${left.length}`)
  check(together(left) === 0 && left.every(n => n.midi >= 40 && n.midi < 52), 'one at a time, in one place')
  check(left.slice(0, 4).every((n, i) => n.midi % 12 === [48, 45, 41, 43][i] % 12), `the song's own bass notes — ${left.slice(0, 4).map(n => n.midi)}`)
  check(easy.tracks.some(t => t.isDrum) && easy.tracks.some(t => /bass/i.test(t.name ?? '')), 'the band stays')

  // ── full: the song's own piano ──
  const full = songAtLevel(song, 'full')
  const own = full.tracks.filter(t => /piano|hand/i.test(t.name ?? '')).flatMap(t => t.notes)
  check(own.length === 256, `full: the piano as written — ${own.length}`)
  // a piano heard twice in the whole song, or none: the tune with chords and bass
  for (const p of ['a few', undefined] as const) {
    const s = songAtLevel(pop({ piano: p }), 'full')
    check(part(s, 'R').length >= 128 && part(s, 'L').length >= 32, `full, piano: ${p ?? 'none'} — ${part(s, 'R').length} and ${part(s, 'L').length}`)
  }
  // a track that isn't called Vocals: read as any song's tune is
  check(part(songAtLevel(pop({ singer: 'Track 1' }), 'tune'), 'R').length === 128, 'the tune is found without its name')

  // ── a piano piece: every level fewer notes than the next, in time with it ──
  for (const name of ['Scott Joplin - The Entertainer', 'Mozart - Rondo Alla Turca']) {
    const piece = parseMidiBuffer(asBuffer(readFileSync(`public/Demo/${name}.mid`)), name, '')
    const count = Object.fromEntries(LEVELS.map(l => { const s = songAtLevel(piece, l); return [l, (l === 'full' ? s.tracks.flatMap(t => t.notes) : [...part(s, 'R'), ...part(s, 'L')]).length] })) as Record<Level, number>
    check(count.tune > 50 && count.tune < count.easy && count.easy < count.full, `${name}: ${JSON.stringify(count)}`)
    const starts = piece.tracks.flatMap(t => t.notes.map(n => n.time)).sort((a, b) => a - b)
    check(part(songAtLevel(piece, 'easy'), 'R').every(n => starts.some(s => Math.abs(s - n.time) < 0.002)), `${name}: nothing moved in time`)
  }

  // ── the rules by themselves ──
  const beats = Array.from({ length: 20 }, (_, i) => i * 0.5)
  const n = (midi: number, time: number, duration = 0.1) => ({ midi, time, duration })
  check(calm([n(60, 0), n(62, 0.125), n(64, 0.25), n(65, 0.375), n(67, 0.5)], beats).map(x => x.midi).join() === '60,64,67', 'quick notes: those on the beat and the half stay')
  check(calm([n(60, 0), n(72, 0)], beats).map(x => x.midi).join() === '72', 'of two at once the top one')
  check(calm([], beats).length === 0 && calm([n(60, 0)], []).length === 1, 'no notes, no beats')
  const low = lowNotes([n(36, 0), n(48, 0), n(36, 1), n(43, 3)], [0, 2, 4], 6)
  check(low.map(x => x.midi).join() === '48,43' && low[0].duration > 1.8, `the same low note again is held — ${low.map(x => x.midi)}`)
  // drums alone: nothing to play, and nothing breaks
  const d = new Midi(); const dt = d.addTrack(); dt.channel = 9; dt.addNote({ midi: 36, time: 0, duration: 0.1 })
  check(songAtLevel(parseMidiBuffer(asBuffer(d.toArray()), 'd.mid', ''), 'easy').tracks.length === 1, 'drums alone')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
