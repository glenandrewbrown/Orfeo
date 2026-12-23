import { assignPictures, COLOURS, pictureOf, THINGS } from './pictures'

export function runPicturesTest(): number {
  console.group('[pictures] self-check')
  let pass = 0, fail = 0
  const check = (c: boolean, m: string) => { c ? pass++ : (fail++, console.error('FAIL:', m)) }

  const pairs = THINGS.length * COLOURS.length
  const looks = new Set(Array.from({ length: pairs }, (_, i) => { const p = pictureOf(i); return `${p.thing} ${p.colour.name}` }))
  check(looks.size === pairs, `every number up to ${pairs} is a picture of its own — got ${looks.size}`)
  check(!!pictureOf(-1).thing && !!pictureOf(1e9).colour, 'a number from anywhere still gives a picture')

  const keys = Array.from({ length: 60 }, (_, i) => `/lib/song ${i}`)
  const first = assignPictures(keys, {})
  check(new Set(Object.values(first)).size === 60, '60 songs, 60 different pictures')
  const things = (pictures: Record<string, number>) => new Set(Object.values(pictures).map(n => pictureOf(n).thing)).size
  check(things(assignPictures(keys.slice(0, 24), {})) === 24, `24 songs, 24 different things: no two cats while a fish is free — got ${things(assignPictures(keys.slice(0, 24), {}))}`)
  const later = assignPictures(keys.slice(0, 24), assignPictures(keys.slice(0, 9), {}))
  check(things(later) === 24, 'also when they are added a few at a time')
  const more = assignPictures([...keys, '/lib/a new one'], first)
  check(keys.every(k => more[k] === first[k]), 'a new song leaves the others their pictures')
  check(!Object.values(first).includes(more['/lib/a new one']), 'and gets one of its own')
  check(assignPictures(keys, first) === first, 'nothing new: the very same object')
  const many = Array.from({ length: pairs + 20 }, (_, i) => `k${i}`)
  check(Object.keys(assignPictures(many, {})).length === pairs + 20, 'more songs than pictures: they repeat, none is left out')

  console.log(`${pass} passed, ${fail} failed`)
  console.groupEnd()
  return fail
}
