import { useRef } from 'react'
import { t } from '../../utils/i18n'

// ── How far the song is: press or drag anywhere on it ────────────────────────
// `onMove` while dragging, `onSet` where it's let go (or stepped to with the arrows).
export default function SongBar({ at, length, onMove, onSet }: { at: number; length: number; onMove: (sec: number) => void; onSet: (sec: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const secAt = (x: number) => {
    const r = ref.current!.getBoundingClientRect()
    return Math.max(0, Math.min(length, ((x - r.left) / r.width) * length))
  }
  const share = length > 0 ? Math.min(1, at / length) * 100 : 0
  return (
    <div ref={ref} className="simple-song-bar app-no-drag" role="slider" tabIndex={0} aria-label={t`Song position`}
      aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(at)}
      onPointerDown={e => { if (!length) return; e.currentTarget.setPointerCapture(e.pointerId); dragging.current = true; onMove(secAt(e.clientX)) }}
      onPointerMove={e => { if (dragging.current) onMove(secAt(e.clientX)) }}
      onPointerUp={e => { if (!dragging.current) return; dragging.current = false; onSet(secAt(e.clientX)) }}
      onKeyDown={e => {
        const step = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : 0
        if (!step || !length) return
        e.preventDefault()
        onSet(Math.max(0, Math.min(length, at + step)))
      }}>
      <i /><i style={{ width: `${share}%` }} /><b style={{ left: `${share}%` }} />
    </div>
  )
}
