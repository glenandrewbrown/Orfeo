import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

// ── A button that shows what's chosen, and opens a tray to choose another ────
// The tray closes when something is picked (or with Esc, or a press anywhere else).
export default function Tray({ name, value, icon, children, stay, small }: {
  name: string; value?: string; icon: ReactNode; children: (close: () => void) => ReactNode
  /** picking doesn't close it: there's more to choose, or it's stepped through */
  stay?: boolean
  small?: boolean
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    // before the simple view's own keys: Esc closes the tray, it doesn't leave the song
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus() } }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true) }
  }, [open])
  return (
    <div ref={root} className="simple-tray">
      <button ref={button} className={`simple-tool${open ? ' open' : ''}${small ? ' small' : ''}`} aria-expanded={open} aria-controls={open ? id : undefined} aria-label={value ? `${name}: ${value}` : name} onClick={() => setOpen(!open)}>
        {icon}{!small && <span>{value ?? name}</span>}
      </button>
      {open && <div id={id} className="simple-tray-card" role="group" aria-label={name}>{children(() => { if (!stay) setOpen(false) })}</div>}
    </div>
  )
}
