import { parseFile, selectCover } from 'music-metadata'
import type { SongTags } from '../src/types'

// ── What a recording says about itself (simple view) ─────────────────────────
// Its name, who plays it, and its cover, which is the picture on its tile.
const COVER_TYPES = /^image\/(jpeg|jpg|png|webp|gif)$/i
const BIGGEST_COVER = 8_000_000

export async function readSongTags(path: string): Promise<SongTags | null> {
  try {
    const { common } = await parseFile(path, { duration: false })
    const cover = selectCover(common.picture)
    return {
      title: common.title?.trim() || undefined,
      artist: common.artist?.trim() || undefined,
      cover: cover && COVER_TYPES.test(cover.format) && cover.data.length <= BIGGEST_COVER
        ? { type: cover.format, bytes: cover.data } : undefined,
    }
  } catch {
    return null   // unreadable tags: the song still plays, under its file name
  }
}
