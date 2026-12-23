import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus, LoaderCircle, Piano, Headphones, Settings, FolderOpen, LogOut, Users, Wand2, FolderCog } from 'lucide-react'
import { useStore } from '../../store'
import { addSongs, leaveSimpleView, openSong, say, useSimple } from '../../simple/simpleView'
import { getReady, toPrepare, useSongPrep } from '../../simple/songPrep'
import { buildShelf, shelfToShow, type ShelfSong } from '../../simple/shelf'
import { t } from '../../utils/i18n'
import SongPicture, { useTold } from './SongPicture'
import './prep.css'

// ── The songs, on the keys of a piano ────────────────────────────────────────
const KEY_WIDTH = 210          // about: as many as fit side by side
const BLACK_AFTER = [0, 1, 3, 4, 5]   // C D F G A have a black key after them, E and B don't

export default function SongShelf() {
  const files = useSimple(s => s.files)
  const adding = useSimple(s => s.adding)
  const songs = useMemo(() => shelfToShow(buildShelf(files ?? [])), [files])
  const able = useSongPrep(s => s.able)
  const making = useSongPrep(s => s.songs)
  const box = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState(6)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setCols(Math.max(3, Math.round(e.contentRect.width / KEY_WIDTH))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const fresh = useSimple(s => s.fresh)
  useEffect(() => { if (fresh.length) box.current?.querySelector('.simple-pic.fresh')?.scrollIntoView({ block: 'center' }) }, [fresh])

  // the rest of the last row are keys without a song, so it's always a whole keyboard
  const keys = Math.max(cols, Math.ceil(songs.length / cols) * cols)
  return (
    <>
      <header className="simple-head">
        <h1>{t`Songs`}</h1>
        <GrownUps />
        <button className="simple-btn main" disabled={adding} onClick={() => { void addSongs() }}>
          {adding ? <LoaderCircle size={26} className="simple-spin" /> : <Plus size={28} strokeWidth={2.6} />}
          {adding ? t`Adding…` : t`Add songs`}
        </button>
      </header>
      <div className="simple-shelf" ref={box}>
        <ul className="simple-keys" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: keys }, (_, i) => {
            const song = songs[i]
            const canMake = able && !!song && !!toPrepare(song) && !making.some(m => m.path === song.audio?.path)
            return (
              <li key={song?.key ?? `empty ${i}`} aria-hidden={!song || undefined}
                className={[BLACK_AFTER.includes(i % 7) && (i + 1) % cols !== 0 && 'black-after', canMake && 'can-make'].filter(Boolean).join(' ') || undefined}>
                {song ? <SongKey song={song} /> : <span className="simple-key empty" />}
                {canMake && <button className="simple-make" onClick={() => getReady([song])}><Wand2 size={20} />{t`Get the notes`}</button>}
              </li>
            )
          })}
        </ul>
        {files && !songs.length && <p style={{ margin: 0, padding: 32, textAlign: 'center', fontSize: 20 }}>{t`Drop songs here, or press Add songs.`}</p>}
      </div>
    </>
  )
}

function SongKey({ song }: { song: ShelfSong }) {
  const opening = useSimple(s => s.opening === song.key)
  const fresh = useSimple(s => s.fresh.includes(song.key))
  const title = useTold(song).title ?? song.title
  const making = useSongPrep(s => s.songs.find(m => m.path === song.audio?.path))
  const Badge = opening ? LoaderCircle : song.notes ? Piano : Headphones
  return (
    <button className={`simple-key${opening ? ' down' : ''}`} onClick={() => { void openSong(song) }}
      aria-label={song.notes ? t`Play ${title}` : t`Listen to ${title}`}>
      <SongPicture song={song} size="min(100%, 172px)" fresh={fresh}>
        {making && (
          <span className={`simple-prep ${making.state}`} role="progressbar" aria-label={t`Getting ready`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(making.at * 100)}>
            <i style={{ '--at': making.at } as React.CSSProperties}><Wand2 size={36} aria-hidden /></i>
          </span>
        )}
        <span className="simple-badge"><Badge size={22} className={opening ? 'simple-spin' : undefined} /></span>
      </SongPicture>
      <span className="simple-key-title">{title}</span>
      {making && <span className="simple-key-soon">{making.state === 'working' ? t`Getting ready…` : t`Next in line`}</span>}
    </button>
  )
}

/** Where the Score Transcriber folder is: asked once, and recordings get notes from then on */
async function pickTools(): Promise<void> {
  const ok = await window.electronAPI.pickSongTools()
  if (ok === null) return
  if (ok) useSongPrep.setState({ able: true })
  say(ok ? t`All set. Recordings you add now get their notes.` : t`That isn't the Score Transcriber folder. It has a file called transcribe_score.py in it.`)
}

/** What a young beginner has no use for, behind a small button */
function GrownUps() {
  const [open, setOpen] = useState(false)
  const folder = useStore(s => s.libraryFolder)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true) }
  }, [open])
  const pick = (fn: () => void) => () => { setOpen(false); fn() }
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button className="simple-btn quiet" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}><Users size={20} />{t`Grown-ups`}</button>
      {open && (
        <div className="simple-menu" role="menu">
          <button role="menuitem" onClick={pick(leaveSimpleView)}><LogOut size={20} />{t`Open the full Orfeo`}</button>
          <button role="menuitem" onClick={pick(() => useStore.getState().openSettingsWindow())}><Settings size={20} />{t`Settings`}</button>
          <button role="menuitem" onClick={pick(() => { void pickTools() })}><FolderCog size={20} />{t`Set up notes for recordings`}</button>
          {folder && <button role="menuitem" onClick={pick(() => { void window.electronAPI.openFolderInExplorer(folder) })}><FolderOpen size={20} />{t`Open the songs folder`}</button>}
        </div>
      )}
    </div>
  )
}
