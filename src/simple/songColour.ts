// ── A song's own colour (simple view) ────────────────────────────────────────
// The play screen is painted in it: the colour of the song's picture, or the
// strongest colour on its cover. Pure: pixels in, colours out.

export interface SongColour {
  /** the frame around the music */
  back: string
  /** what's written on it */
  ink: string
  /** its shaded edge */
  edge: string
  /** behind the falling notes: nearly white */
  stage: string
}

export const LIGHT_INK = '#fff6e6'
export const DARK_INK = '#2a1c33'

type RGB = [number, number, number]
const rgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB
const hex = (c: RGB) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
const mix = (a: RGB, b: RGB, share: number): RGB => a.map((v, i) => v + (b[i] - v) * share) as RGB

const light = (c: RGB) => {
  const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string): number => {
  const [x, y] = [light(rgb(a)), light(rgb(b))].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** The frame, its ink, edge and stage from one colour: moved lighter or darker
 *  until its ink can be read on it */
export function songColour(back: string): SongColour {
  let c = rgb(back)
  // near white or near black isn't a colour to paint with
  if (light(c) > 0.62) c = mix(c, [0, 0, 0], 0.2)
  if (light(c) < 0.04) c = mix(c, [255, 255, 255], 0.16)
  for (let i = 0; i < 12; i++) {
    const at = hex(c), best = Math.max(contrast(at, LIGHT_INK), contrast(at, DARK_INK))
    if (best >= 4.5) break
    c = mix(c, contrast(at, LIGHT_INK) >= contrast(at, DARK_INK) ? [0, 0, 0] : [255, 255, 255], 0.06)
  }
  const at = hex(c)
  return {
    back: at,
    ink: contrast(at, LIGHT_INK) >= contrast(at, DARK_INK) ? LIGHT_INK : DARK_INK,
    edge: hex(mix(c, [0, 0, 0], 0.26)),
    stage: hex(mix(c, [255, 255, 255], 0.9)),
  }
}

/** The strongest colour on a cover (RGBA pixels); null when it has none, as a black and white one */
export function strongest(pixels: ArrayLike<number>): string | null {
  // counted by hue, in twelve; how vivid a pixel is, is what it counts for
  const bins = Array.from({ length: 12 }, () => ({ weight: 0, sum: [0, 0, 0] as RGB }))
  let count = 0
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    count++
    const c: RGB = [pixels[i], pixels[i + 1], pixels[i + 2]]
    const max = Math.max(...c), min = Math.min(...c), d = max - min
    if (d < 40) continue
    const hue = max === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4
    const bin = bins[Math.min(11, Math.floor(hue * 2))], w = (d / 255) * (d / Math.max(1, max))
    bin.weight += w
    for (let k = 0; k < 3; k++) bin.sum[k] += c[k] * w
  }
  const best = bins.reduce((a, b) => (b.weight > a.weight ? b : a))
  // a speck of colour on a grey cover isn't the cover's colour
  if (!count || best.weight / count < 0.02) return null
  return hex(best.sum.map(v => v / best.weight) as RGB)
}
