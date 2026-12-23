import { useEffect, useMemo, useState } from 'react'
import {
  Cat, Rocket, Fish, Moon, Cherry, Sailboat, Bird, Star, Snail, Umbrella, Rabbit, Sun, Dog, Bike, Turtle, Flower2,
  Ghost, IceCreamCone, Squirrel, TreePine, Crown, Snowflake, Car, CakeSlice, type LucideIcon,
} from 'lucide-react'
import { pictureOf, type Thing } from '../../simple/pictures'
import { songColour, strongest, type SongColour } from '../../simple/songColour'
import type { ShelfSong } from '../../simple/shelf'
import { useSimple } from '../../simple/simpleView'

const ICONS: Record<Thing, LucideIcon> = {
  cat: Cat, rocket: Rocket, fish: Fish, moon: Moon, cherry: Cherry, sailboat: Sailboat, bird: Bird, star: Star, snail: Snail,
  umbrella: Umbrella, rabbit: Rabbit, sun: Sun, dog: Dog, bike: Bike, turtle: Turtle, flower: Flower2, ghost: Ghost,
  icecream: IceCreamCone, squirrel: Squirrel, tree: TreePine, crown: Crown, snowflake: Snowflake, car: Car, cake: CakeSlice,
}

// ── What a recording says about itself, read once ────────────────────────────
// A few at a time: a shelf of a hundred songs would otherwise open a hundred files at once.
export interface Told { title?: string; artist?: string; cover?: string; colour?: string }
const told = new Map<string, Told>()
/** The strongest colour on a cover, looked for on a very small copy of it */
async function colourOf(cover: Blob): Promise<string | undefined> {
  try {
    const small = await createImageBitmap(cover, { resizeWidth: 40, resizeHeight: 40, resizeQuality: 'medium' })
    const ctx = new OffscreenCanvas(40, 40).getContext('2d')!
    ctx.drawImage(small, 0, 0)
    small.close()
    return strongest(ctx.getImageData(0, 0, 40, 40).data) ?? undefined
  } catch { return undefined }   // a cover that can't be read: the picture's own colour
}
const waiting: { path: string; done: (t: Told) => void }[] = []
let reading = 0
function next(): void {
  while (reading < 4 && waiting.length) {
    const { path, done } = waiting.shift()!
    reading++
    void window.electronAPI.songTags(path).catch(() => null).then(async tags => {
      const cover = tags?.cover && new Blob([tags.cover.bytes as Uint8Array<ArrayBuffer>], { type: tags.cover.type })
      const t: Told = { title: tags?.title, artist: tags?.artist, cover: cover ? URL.createObjectURL(cover) : undefined, colour: cover ? await colourOf(cover) : undefined }
      told.set(path, t)
      done(t)
    }).finally(() => { reading--; next() })
  }
}

/** The title, artist and cover inside a song's recording (empty while they're read, or without one) */
export function useTold(song: ShelfSong | null): Told {
  const path = song?.audio?.path
  const [, again] = useState(0)
  useEffect(() => {
    if (!path || told.has(path)) return
    let here = true
    waiting.push({ path, done: () => { if (here) again(n => n + 1) } })
    next()
    return () => { here = false }
  }, [path])
  return (path && told.get(path)) || {}
}

/** The colour the song's screens are painted in: its cover's, or its picture's */
export function useSongColour(song: ShelfSong | null): SongColour {
  const { colour } = useTold(song)
  const own = pictureOf(useSimple(s => (song && s.pictures[song.key]) ?? 0)).colour.back
  return useMemo(() => songColour(colour ?? own), [colour, own])
}

/** The song's picture: its cover, or the one Orfeo gave it (simple/pictures.ts) */
export default function SongPicture({ song, size, fresh, children }: { song: ShelfSong; size: number | string; fresh?: boolean; children?: React.ReactNode }) {
  const { cover } = useTold(song)
  const { thing, colour } = pictureOf(useSimple(s => s.pictures[song.key] ?? 0))
  const Icon = ICONS[thing]
  return (
    <span className={`simple-pic${fresh ? ' fresh' : ''}`} style={{ width: size, aspectRatio: '1', ...(cover ? {} : { background: colour.back, color: colour.ink }) }}>
      {cover ? <img src={cover} alt="" draggable={false} /> : <Icon width="62%" height="62%" strokeWidth={1.7} aria-hidden />}
      {children}
    </span>
  )
}
