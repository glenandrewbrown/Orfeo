import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { addSongs, readShelf, say, useSimple } from '../../simple/simpleView'
import { followSongPrep, prepWords } from '../../simple/songPrep'
import { buildShelf, cleanTitle } from '../../simple/shelf'
import { t } from '../../utils/i18n'
import type { ShelfSong } from '../../simple/shelf'
import SongShelf from './SongShelf'
import { useSongColour } from './SongPicture'
import SimplePlay from './SimplePlay'
import SimpleListen from './SimpleListen'
import { useSimpleKeys } from './useSimpleKeys'
import './simple.css'

// ── The simple view: the songs, playing one, or listening to one ─────────────
// What it does is in src/simple/simpleView.ts. Songs can be dropped anywhere on it.
export default function SimpleView() {
  const at = useSimple(s => s.at)
  const song = useSimple(s => s.song)
  const said = useSimple(s => s.said)
  const [over, setOver] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void readShelf()
    followSongPrep(n => {
      const path = n.ready ?? n.failed!.path
      void Promise.all([window.electronAPI.songTags(path).catch(() => null), readShelf()]).then(([tags]) => {
        // on the shelf the song says it by itself too: the ring round its picture
        const song = n.ready ? buildShelf(useSimple.getState().files ?? []).find(s => s.audio?.path === path) : undefined
        if (song) useSimple.setState(s => ({ fresh: [...s.fresh, song.key] }))
        if (useSimple.getState().at === 'songs') say(prepWords(n, tags?.title ?? cleanTitle(path.split(/[\\/]/).pop()!)))
      })
    })
    const back = () => { if (useSimple.getState().at === 'songs' && !useSimple.getState().adding) void readShelf() }
    window.addEventListener('focus', back)
    return () => window.removeEventListener('focus', back)
  }, [])

  const paint = usePaint(song)
  const files = (e: React.DragEvent) => e.dataTransfer.types.includes('Files')
  return (
    <div ref={root} className={`simple${at === 'songs' ? '' : ' in-song'}`} style={at !== 'songs' && song ? paint : undefined}
      // a button pressed with the mouse doesn't keep the focus: Space is play and stop again
      onMouseDown={e => { if ((e.target as Element).closest('button')) e.preventDefault() }}
      onDragOver={e => { if (files(e)) { e.preventDefault(); setOver(true) } }}
      onDragLeave={e => { if (!root.current?.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={e => {
        if (!files(e)) return
        e.preventDefault()
        setOver(false)
        void addSongs([...e.dataTransfer.files].map(f => window.electronAPI.getPathForFile(f)).filter(Boolean))
      }}>
      <div className="simple-drag app-drag-region" />
      {at === 'play' && song ? <SimplePlay key={song.key} /> : at === 'listen' && song ? <SimpleListen key={song.key} /> : <><ShelfKeys /><SongShelf /></>}
      {over && <div className="simple-over simple-drop"><div><Plus size={96} color="var(--text-amber)" /><h2>{t`Add songs`}</h2></div></div>}
      {said && <div className="simple-said" role="status" onClick={() => useSimple.setState({ said: null })}>{said}</div>}
    </div>
  )
}

/** The open song's colours, for simple.css */
function usePaint(song: ShelfSong | null): React.CSSProperties {
  const c = useSongColour(song)
  return { '--song': c.back, '--song-ink': c.ink, '--song-edge': c.edge, '--stage': c.stage } as React.CSSProperties
}

/** The songs: nothing to play with Space, but Ctrl+O adds songs here too */
function ShelfKeys() { useSimpleKeys(null); return null }
