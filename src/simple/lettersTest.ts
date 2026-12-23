import { letterFor, songFifths } from './letters'

export function runLettersTest(): number {
  let passed = 0, failed = 0
  const ok = (what: string, good: boolean, got?: unknown) => {
    if (good) { passed++; console.log(`  ✓ ${what}`) }
    else { failed++; console.error(`  ✗ ${what}`, got ?? '') }
  }
  ok('white keys', [60, 62, 64, 65, 67, 69, 71].map(m => letterFor(m, 0, 'english')).join('') === 'CDEFGAB')
  ok('a sharp where the music has one', letterFor(66, 1, 'english') === 'F♯' && letterFor(70, 0, 'english') === 'A♯')
  ok('a flat in a key with flats', letterFor(66, -4, 'english') === 'G♭' && letterFor(70, -1, 'english') === 'B♭')
  ok('do re mi', letterFor(67, 0, 'solfege') === 'Sol' && letterFor(66, 2, 'solfege') === 'Fa♯' && letterFor(70, -2, 'solfege') === 'Si♭')
  ok('H and B', letterFor(71, 0, 'central-european') === 'H' && letterFor(70, -1, 'central-european') === 'B')
  ok('names switched off elsewhere still help here', letterFor(60, 0, 'hidden') === 'C')
  const key = (semitone: number, isMinor: boolean, transpose = 0) => ({ semitone, isMinor, transpose }) as Parameters<typeof songFifths>[0]
  ok('the key signature', songFifths(key(9, true)) === 0 && songFifths(key(7, false)) === 1 && songFifths(key(5, false)) === -1 && songFifths(null) === 0)
  ok('transposed with the song', songFifths(key(0, false, 2)) === 2 && songFifths(key(0, false, -2)) === -2)
  console.log(`letters: ${passed} passed, ${failed} failed`)
  return failed
}
