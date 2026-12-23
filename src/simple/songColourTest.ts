import { COLOURS } from './pictures'
import { contrast, songColour, strongest } from './songColour'

export function runSongColourTest(): number {
  let failed = 0
  const ok = (what: string, good: boolean, got?: unknown) => {
    if (good) console.log(`  ✓ ${what}`)
    else { failed++; console.error(`  ✗ ${what}`, got ?? '') }
  }
  const odd = ['#ffffff', '#000000', '#7f7f7f', '#ffff00', '#0000ff', '#101014', '#e8a027']
  const all = [...COLOURS.map(c => c.back), ...odd].map(songColour)
  ok('the ink can be read on every frame', all.every(c => contrast(c.back, c.ink) >= 4.5), all.map(c => [c.back, contrast(c.back, c.ink)]))
  ok('the stage stays light behind the notes', all.every(c => contrast(c.stage, '#13131c') > 14), all.map(c => c.stage))
  ok('white isn\'t painted white, nor black black', songColour('#ffffff').back !== '#ffffff' && songColour('#000000').back !== '#000000')

  const cover = (parts: [number, number[]][]) => parts.flatMap(([n, c]) => Array.from({ length: n }, () => [...c, 255]).flat())
  ok('a pink patch on a dark cover wins', strongest(cover([[800, [18, 16, 22]], [200, [240, 90, 150]]])) === '#f05a96', strongest(cover([[800, [18, 16, 22]], [200, [240, 90, 150]]])))
  ok('a black and white cover has none', strongest(cover([[500, [10, 10, 10]], [500, [240, 240, 240]]])) === null)
  ok('a speck of red doesn\'t count', strongest(cover([[990, [128, 128, 128]], [10, [250, 20, 20]]])) === null)
  ok('nothing at all', strongest([]) === null)
  console.log(`songColour: ${7 - failed} passed, ${failed} failed`)
  return failed
}
