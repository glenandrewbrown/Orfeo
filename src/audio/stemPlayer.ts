import { recordingTime, type SyncPoint } from '../simple/songParts'

// ── The recording's parts, played as one ─────────────────────────────────────
// All parts of a song (the singer, the piano, the band) come out of this one
// player, cut at the very same places, so they can't run apart: a part switched
// off and on again is still in time. Slower than the song it keeps its pitch
// (WSOLA: short pieces of the recording laid over each other, each moved a few
// milliseconds to where its wave meets the one before). At the song's own speed
// it's the recording untouched. Where to cut is worked out on the whole mix,
// heard or not, so switching parts never changes the timing.
// Pure: it runs in the audio thread (recording.worklet.ts) and in the tests.

/** One part, both ears, at half its loudness: parts added together can pass full scale */
export interface Part { l: Int16Array; r: Int16Array }
export const PART_SCALE = 16384

const HOP = 1024          // a piece: 23 ms at 44.1 kHz
const SEEK = 512          // how far a piece may be moved to meet the last one
const COARSE = 4          // first looked for on every 4th sample, then finely
const KEEP_SEC = 0.004    // this near where it should be, the recording just runs on
const FADE_SEC = 0.012    // in and out, so nothing clicks

export interface Start { /** output time (s) it starts at */ when: number; /** the notes' time (s) */ from: number; /** song seconds per second */ ratio: number }

export class StemPlayer {
  private parts: Part[] = []
  private gains: { now: number; to: number }[] = []
  private mix = new Int16Array(0)      // every part, both ears, for finding where waves meet
  private thin = new Float32Array(0)   // the same, every 4th sample
  private sync: SyncPoint[] | null = null
  private pending: Start | null = null
  private on = false
  private leaving = false
  private level = 0                    // the fade in and out, 0..1
  private at = 0                       // the notes' time at the next piece
  private ratio = 1
  private last = 0                     // where the last piece started in the recording (samples)
  private used = HOP                   // how much of the piece in hand is played
  private outL = new Float32Array(HOP)
  private outR = new Float32Array(HOP)
  private fadeIn = Float32Array.from({ length: HOP }, (_, i) => Math.sin((i + 0.5) / HOP * Math.PI / 2) ** 2)

  constructor(private rate: number) {}

  load(parts: Part[], gains: number[], sync: SyncPoint[] | null): void {
    this.parts = parts
    this.gains = parts.map((_, i) => ({ now: gains[i] ?? 1, to: gains[i] ?? 1 }))
    this.sync = sync
    const n = Math.max(0, ...parts.map(p => p.l.length))
    this.mix = new Int16Array(n)
    for (let i = 0; i < n; i++) {
      let s = 0
      for (const p of parts) s += (p.l[i] ?? 0) + (p.r[i] ?? 0)
      this.mix[i] = Math.max(-32768, Math.min(32767, s / 2))
    }
    this.thin = new Float32Array(Math.floor(n / COARSE))
    for (let i = 0; i < this.thin.length; i++) {
      let s = 0
      for (let k = 0; k < COARSE; k++) s += this.mix[i * COARSE + k]
      this.thin[i] = s / COARSE
    }
    this.pending = null; this.on = this.leaving = false; this.level = 0; this.used = HOP
  }
  setSync(sync: SyncPoint[] | null): void { this.sync = sync }
  setGain(part: number, gain: number): void { if (this.gains[part]) this.gains[part].to = gain }
  setRatio(ratio: number): void { this.ratio = ratio; if (this.pending) this.pending.ratio = ratio }
  play(start: Start): void { this.pending = { ...start }; this.leaving = this.on }
  stop(): void { this.pending = null; this.leaving = this.on }
  get playing(): boolean { return this.on && !this.leaving }

  /** The notes' time of the sound that comes out next */
  position(): number { return this.at - (HOP - this.used) / this.rate * this.ratio }

  private sampleOf(notes: number): number { return Math.round(recordingTime(notes, this.sync) * this.rate) }

  /** Fills one block of sound; `now` is the output time (s) of its first sample */
  render(l: Float32Array, r: Float32Array, now: number): void {
    const step = 1 / (FADE_SEC * this.rate)
    for (let i = 0; i < l.length; i++) {
      if (this.pending && !this.on && now + i / this.rate >= this.pending.when) this.begin(now + i / this.rate)
      if (!this.on) { l[i] = r[i] = 0; continue }
      if (this.used >= HOP) this.piece()
      this.level = this.leaving ? Math.max(0, this.level - step) : Math.min(1, this.level + step)
      l[i] = this.outL[this.used] * this.level
      r[i] = this.outR[this.used] * this.level
      this.used++
      if (this.leaving && this.level === 0) this.on = this.leaving = false
    }
  }

  private begin(now: number): void {
    const p = this.pending!
    this.pending = null
    this.ratio = p.ratio
    this.at = p.from + (now - p.when) * p.ratio   // begun late (the last sound was still fading): caught up
    this.last = this.sampleOf(this.at) - HOP
    this.used = HOP
    this.level = 0
    this.on = true; this.leaving = false
  }

  /** The next piece: where the last one runs on, faded into where the song is */
  private piece(): void {
    // a piece is loudest at its end (where the next one starts to fade in), so that's
    // the moment that has to be on time: slowed down, its start comes a little early
    const on = this.last + HOP, target = this.sampleOf(this.at + HOP / this.rate * this.ratio) - HOP
    const start = Math.abs(target - on) <= KEEP_SEC * this.rate ? on : this.meet(on, target)
    this.outL.fill(0); this.outR.fill(0)
    this.parts.forEach((p, k) => {
      const g = this.gains[k], d = (g.to - g.now) / HOP
      if (!g.now && !g.to) return
      let gain = g.now / PART_SCALE
      for (let i = 0; i < HOP; i++, gain += d / PART_SCALE) {
        const a = on + i, b = start + i
        if (start === on) {
          this.outL[i] += (p.l[a] ?? 0) * gain
          this.outR[i] += (p.r[a] ?? 0) * gain
        } else {
          const f = this.fadeIn[i]
          this.outL[i] += ((p.l[a] ?? 0) * (1 - f) + (p.l[b] ?? 0) * f) * gain
          this.outR[i] += ((p.r[a] ?? 0) * (1 - f) + (p.r[b] ?? 0) * f) * gain
        }
      }
      g.now = g.to
    })
    this.last = start
    this.at += HOP / this.rate * this.ratio
    this.used = 0
  }

  /** The place near `target` whose wave is most like the one at `on` */
  private meet(on: number, target: number): number {
    const best = this.closest(this.thin, Math.round(on / COARSE), Math.round(target / COARSE), SEEK / COARSE, HOP / COARSE, 1) * COARSE
    return this.closest(this.mix, on, best, COARSE, HOP, 3)
  }
  private closest(wave: Int16Array | Float32Array, on: number, target: number, reach: number, length: number, stride: number): number {
    let best = target, score = -Infinity
    for (let d = -reach; d <= reach; d++) {
      const at = target + d
      if (at < 0 || at + length > wave.length || on < 0 || on + length > wave.length) continue
      let same = 0, loud = 1e-9
      for (let i = 0; i < length; i += stride) { const b = wave[at + i]; same += wave[on + i] * b; loud += b * b }
      // as good as equal: the nearer one (silence, a long steady tone)
      const s = same / Math.sqrt(loud) * (1 - 0.02 * Math.abs(d) / reach)
      if (s > score) { score = s; best = at }
    }
    return best
  }
}
