import { create } from 'zustand'
import { useStore } from '../store'
import { outputLatencySec } from './engine'
import { simAvailable } from '../utils/midiSimulator'
import { PART_SCALE, type Part } from './stemPlayer'
import type { FromPlayer, ToPlayer } from './recording.worklet'
import type { StemRole, SyncPoint } from '../simple/songParts'

// ── The real recording, in time with the notes ───────────────────────────────
// The song's clock is the one everything on screen follows (hooks/usePlayback.ts);
// the recording follows it too. Play, pause, a jump, another speed: whatever moves
// the clock moves the recording, so nothing else has to know about it. Where the
// clock is heard is worked out as for the key lights (outputLatencySec), and the
// audio thread says a few times a second where it is, so a recording that runs a
// hair faster or slower than the clock is put right before anyone hears it.

/** What a listener can switch: the singer, the piano, the band, or (a recording
 *  that isn't taken apart) the whole song */
export type Voice = 'vocals' | 'piano' | 'band' | 'song'
const VOICE_OF: Record<StemRole, Voice> = { vocals: 'vocals', piano: 'piano', drums: 'band', bass: 'band', guitar: 'band', other: 'band' }
export const VOICES: Voice[] = ['vocals', 'band', 'piano', 'song']

interface RecordingState {
  /** null: no recording with this song */
  state: 'loading' | 'ready' | 'failed' | null
  voices: Voice[]
  seconds: number
}
export const useRecording = create<RecordingState>(() => ({ state: null, voices: [], seconds: 0 }))

const RATE = 44100
const LEAD_SEC = 0.03          // told this long ahead, it starts on the sample
const OFF_SEC = 0.025          // further from the clock than this, it's put right
const LOUDNESS = 0.85          // room for the notes you play over it

let ctx: AudioContext | null = null
let node: AudioWorkletNode | null = null
let volume: GainNode | null = null
let making: Promise<void> | null = null
const tell = (m: ToPlayer, move: Transferable[] = []) => node?.port.postMessage(m, move)

async function makePlayer(): Promise<void> {
  const context = new AudioContext({ sampleRate: RATE })
  // read as text and loaded from memory: the audio thread can't open files inside the packaged app
  const { default: url } = await import('./recordingWorkletUrl')
  const code = URL.createObjectURL(new Blob([await (await fetch(url)).text()], { type: 'text/javascript' }))
  try { await context.audioWorklet.addModule(code) } finally { URL.revokeObjectURL(code) }
  node = new AudioWorkletNode(context, 'orfeo-recording', { numberOfInputs: 0, outputChannelCount: [2] })
  node.port.onmessage = ({ data }: MessageEvent<FromPlayer>) => { keepUp(data) }
  volume = new GainNode(context, { gain: useStore.getState().masterVolume * LOUDNESS })
  node.connect(volume).connect(context.destination)
  ctx = context
}

let voices: Voice[] = []
let heard: Partial<Record<Voice, boolean>> = {}
let asked = 0

/** Reads the parts (or the whole recording) and gets them ready to play. The
 *  parts of the band are added together, so there's less to keep. */
export async function loadRecording(files: { role: StemRole | 'song'; path: string }[], sync: SyncPoint[] | null, on: Partial<Record<Voice, boolean>>): Promise<boolean> {
  const me = ++asked
  tell({ do: 'stop' })
  heard = { ...on }
  useRecording.setState({ state: 'loading', voices: [], seconds: 0 })
  try {
    await (making ??= makePlayer().catch(e => { making = null; throw e }))
    const mixed = new Map<Voice, Part>()
    let length = 0
    // one after the other: a decoded part is large, and only its share of the mix is kept
    for (const f of files) {
      const bytes = await window.electronAPI.readRecording(f.path)
      if (me !== asked) return false
      if (!bytes) throw new Error(`no such recording: ${f.path}`)
      const sound = await ctx!.decodeAudioData((bytes as Uint8Array<ArrayBuffer>).slice().buffer)
      if (me !== asked) return false
      length = Math.max(length, sound.length)
      const voice = f.role === 'song' ? 'song' : VOICE_OF[f.role]
      const l = sound.getChannelData(0), r = sound.numberOfChannels > 1 ? sound.getChannelData(1) : l
      const had = mixed.get(voice)
      mixed.set(voice, had ? { l: added(had.l, l), r: added(had.r, r) } : { l: added(null, l), r: added(null, r) })
    }
    voices = VOICES.filter(v => mixed.has(v))
    const parts = voices.map(v => mixed.get(v)!)
    tell({ do: 'load', parts, gains: voices.map(gainOf), sync }, parts.flatMap(p => [p.l.buffer, p.r.buffer]))
    useRecording.setState({ state: 'ready', voices, seconds: length / RATE })
    if (useStore.getState().playbackState === 'playing') start()
    return true
  } catch (e) {
    if (me !== asked) return false
    console.error('[Orfeo] the recording could not be loaded:', e)
    useRecording.setState({ state: 'failed', voices: [], seconds: 0 })
    return false
  }
}
function added(to: Int16Array | null, wave: Float32Array): Int16Array {
  const out = to && to.length >= wave.length ? to : new Int16Array(wave.length)
  if (to && out !== to) out.set(to)
  for (let i = 0; i < wave.length; i++) out[i] = Math.max(-32768, Math.min(32767, out[i] + wave[i] * PART_SCALE))
  return out
}

export function unloadRecording(): void {
  asked++
  voices = []
  tell({ do: 'stop' })
  tell({ do: 'load', parts: [], gains: [], sync: null })
  useRecording.setState({ state: null, voices: [], seconds: 0 })
}

const gainOf = (v: Voice) => (heard[v] === false ? 0 : 1)
export function setVoice(v: Voice, on: boolean): void {
  heard = { ...heard, [v]: on }
  const part = voices.indexOf(v)
  if (part >= 0) tell({ do: 'gain', part, gain: gainOf(v) })
}
export function setRecordingSync(sync: SyncPoint[] | null): void {
  tell({ do: 'sync', sync })
  if (useStore.getState().playbackState === 'playing') start()
}

// ── Following the song's clock ───────────────────────────────────────────────
const ratio = () => { const s = useStore.getState(); return s.originalBpm > 0 ? s.bpm / s.originalBpm : 1 }
// the clock's last tick, and when that was (performance.now(), ms)
let tick = { song: 0, perf: 0 }
const clockAt = (perf: number) => tick.song + (perf - tick.perf) / 1000 * ratio()

/** The moment (performance.now()) sound made at output time `at` is heard */
function heardAt(at: number): number {
  const stamp = ctx!.getOutputTimestamp?.()
  if (stamp?.contextTime && stamp.performanceTime) return stamp.performanceTime + (at - stamp.contextTime) * 1000
  return performance.now() + (at - ctx!.currentTime + (ctx!.outputLatency || ctx!.baseLatency || 0)) * 1000
}
/** The notes' time that should be heard at output time `at`: the clock, less
 *  the time the notes' own sound takes to reach you */
const wantedAt = (at: number) => clockAt(heardAt(at)) - outputLatencySec() * ratio()

function start(): void {
  if (!ctx || useRecording.getState().state !== 'ready') return
  if (ctx.state === 'suspended') { void ctx.resume().then(() => { if (useStore.getState().playbackState === 'playing') start() }); return }
  const when = ctx.currentTime + LEAD_SEC
  tell({ do: 'play', start: { when, from: wantedAt(when), ratio: ratio() } })
  putRight = 0
}

let putRight = 0   // how many times in a row it was off
function keepUp({ at, notes }: FromPlayer): void {
  if (useStore.getState().playbackState !== 'playing' || !ctx) return
  // twice in a row: one odd reading (a busy moment on this side) is no reason to cut
  if (Math.abs(notes - wantedAt(at)) <= OFF_SEC * ratio()) { putRight = 0; return }
  if (++putRight >= 2) start()
}

/** For trying it out (Dev Tools): how far the recording is from the notes, in seconds */
export const recordingOffBy = (): Promise<number | null> => new Promise(done => {
  if (!node || useRecording.getState().state !== 'ready') { done(null); return }
  const once = ({ data }: MessageEvent<FromPlayer>) => { node!.port.removeEventListener('message', once); done(data.notes - wantedAt(data.at)) }
  node.port.addEventListener('message', once)
  setTimeout(() => { node!.port.removeEventListener('message', once); done(null) }, 1000)
})
if (simAvailable) (window as any).__orfeoRecordingOff = recordingOffBy

useStore.subscribe((s, prev) => {
  if (s.masterVolume !== prev.masterVolume && volume) volume.gain.setTargetAtTime(s.masterVolume * LOUDNESS, ctx!.currentTime, 0.02)
  const moved = s.currentTime !== prev.currentTime, began = s.playbackState === 'playing' && prev.playbackState !== 'playing'
  if (!moved && !began && s.playbackState === prev.playbackState && s.bpm === prev.bpm) return
  const perf = performance.now(), wanted = clockAt(perf)
  tick = { song: s.currentTime, perf }
  if (useRecording.getState().state !== 'ready') return
  if (s.playbackState !== 'playing') { if (prev.playbackState === 'playing') tell({ do: 'stop' }); return }
  // begun, or the clock jumped (a loop going round)
  if (began || Math.abs(s.currentTime - wanted) > 0.15) { start(); return }
  if (s.bpm !== prev.bpm) { tell({ do: 'ratio', ratio: ratio() }) }
})
