import { StemPlayer, type Part, type Start } from './stemPlayer'
import type { SyncPoint } from '../simple/songParts'

// ── The audio thread's side of the recording (audio/recording.ts) ────────────
// Everything it does is in stemPlayer.ts; here are only the messages in and,
// a few times a second while it plays, where it is.
export type ToPlayer =
  | { do: 'load'; parts: Part[]; gains: number[]; sync: SyncPoint[] | null }
  | { do: 'play'; start: Start }
  | { do: 'stop' }
  | { do: 'gain'; part: number; gain: number }
  | { do: 'ratio'; ratio: number }
  | { do: 'sync'; sync: SyncPoint[] | null }
/** the notes' time of the sound at output time `at` */
export interface FromPlayer { at: number; notes: number }

declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

class Recording extends AudioWorkletProcessor {
  private player = new StemPlayer(sampleRate)
  private blocks = 0
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<ToPlayer>) => {
      const p = this.player
      if (data.do === 'load') p.load(data.parts, data.gains, data.sync)
      else if (data.do === 'play') p.play(data.start)
      else if (data.do === 'stop') p.stop()
      else if (data.do === 'gain') p.setGain(data.part, data.gain)
      else if (data.do === 'ratio') p.setRatio(data.ratio)
      else p.setSync(data.sync)
    }
  }
  process(_in: Float32Array[][], [out]: Float32Array[][]): boolean {
    if (this.player.playing && this.blocks++ % 64 === 0) this.port.postMessage({ at: currentTime, notes: this.player.position() } satisfies FromPlayer)
    this.player.render(out[0], out[1] ?? out[0], currentTime)
    return true
  }
}
registerProcessor('orfeo-recording', Recording)
