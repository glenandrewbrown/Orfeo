import { useStore } from '../store'
import { useMidiSettings } from '../store/midiSettings'
import type { ParsedMidi, ParsedNote, TrackState } from '../types'
import { enterPractice, leavePractice, usePractice } from './practiceMode'
import { currentMatcher, useWaiting } from './listen'
import { endHold, waitingOn } from './waiting'
import { pianoPlayed } from '../simple/piano'
import './session'   // a pause ends the take, and Play begins a fresh one

const notes = (hand: 'L' | 'R', from: number): ParsedNote[] =>
  Array.from({ length: 60 }, (_, i) => ({ midi: from + (i % 8), time: 1 + i * 0.5, duration: 0.4, velocity: 0.7, trackIndex: 0, hand, handConfidence: 0.95 } as ParsedNote))
const track = (index: number, name: string): TrackState => ({
  index, name, gmName: name, trackName: name, program: 0, group: 'piano', isDrum: false, color: '#888', colorSource: 'default',
  muted: false, solo: false, visible: true, showOnKeyboard: true, volume: 100, pan: 64, chorus: 0, reverb: 0,
})
const settled = () => new Promise<void>(done => setTimeout(done, 0))

export async function runWaitingTest(): Promise<number> {
  console.group('[waiting] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const midi = { fileName: 'Song.mid', _handsApproved: true, duration: 40, tracks: [
    { index: 0, name: 'Piano LH', notes: notes('L', 40) }, { index: 1, name: 'Piano RH', notes: notes('R', 70) },
  ] } as unknown as ParsedMidi
  useStore.setState({ midi, tracks: [track(0, 'Piano LH'), track(1, 'Piano RH')], practiceModeEnabled: true, practiceActive: false, noteEditorActive: false,
    focusActive: false, bpm: 120, originalBpm: 120, currentTime: 0, playbackState: 'paused' })
  useMidiSettings.setState({ devices: [{ key: 'k', name: 'Keys', connected: true, portIds: ['p'] }] })
  check(enterPractice(), 'practising')
  usePractice.setState({ way: 'practise', hand: 'B', waitOn: true })

  // whoever makes the sound starts and stops on what the store tells it, as useAudioEngine does
  let sounding = false
  const stop = useStore.subscribe((s, prev) => {
    if (s.playbackState === 'playing' && prev.playbackState !== 'playing') sounding = true
    if (s.playbackState !== 'playing' && prev.playbackState === 'playing') sounding = false
  })

  useStore.setState({ playbackState: 'playing' }); await settled()
  check(sounding && !useWaiting.getState().holding, 'the song plays up to the first note')
  for (const t of [0.4, 0.8, 1.2]) { useStore.setState({ currentTime: t }); await settled() }   // in steps: one big one is a jump
  check(!sounding && useWaiting.getState().holding && useWaiting.getState().at === 1, 'and waits there')

  // paused while it waits, then Play: it's still at a note nobody played
  endHold(false); await new Promise(done => setTimeout(done, 250))   // long enough for the take to end
  check(!sounding && !useWaiting.getState().holding, 'paused while waiting: just paused')
  useStore.setState({ playbackState: 'playing' }); await settled()
  check(useWaiting.getState().holding && useWaiting.getState().at === 1, 'Play again: it waits at the same note')
  check(!sounding && useStore.getState().playbackState === 'paused', 'and nothing plays on behind the waiting')
  check(currentMatcher()!.summary().pending === 120, 'the notes it waits for are still to play')

  // pressed Play again and again: the same place, every time
  for (let i = 0; i < 2; i++) {
    endHold(false); await new Promise(done => setTimeout(done, i ? 0 : 250))
    useStore.setState({ playbackState: 'playing' }); await settled()
  }
  check(useWaiting.getState().at === 1 && !sounding, 'Pause and Play once more: the same')

  // the simple view: a MIDI port may be a sound card's, so it waits for a piano that has been played
  endHold(false)
  useStore.setState({ simpleView: true })
  check(!waitingOn(), 'simple view, a port nothing was played on: no waiting')
  pianoPlayed('other')
  check(!waitingOn(), 'one that is gone again: no waiting')
  pianoPlayed('k')
  check(waitingOn(), 'a key pressed on it: it is a piano, and the song waits')
  useMidiSettings.setState({ devices: [{ key: 'k', name: 'Keys', connected: false, portIds: ['p'] }] })
  check(!waitingOn(), 'unplugged: no waiting')
  useStore.setState({ simpleView: false })

  stop()
  leavePractice()
  useStore.setState({ midi: null, tracks: [], playbackState: 'stopped', currentTime: 0, practiceModeEnabled: false })
  useMidiSettings.setState({ devices: [] })
  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
