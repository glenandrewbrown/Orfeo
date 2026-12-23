import type { ReactNode } from 'react'

export interface Option<T> { value: T; label: string; icon: ReactNode }

/** One of a few: a picture and a word each */
export default function Choice<T extends string | number>({ name, options, value, onPick, wide }: {
  name: string; options: Option<T>[]; value: T; onPick: (v: T) => void; wide?: boolean
}) {
  return (
    <div className="simple-choice" role="group" aria-label={name}>
      {options.map(o => (
        <button key={o.value} className={`simple-opt${wide ? ' wide' : ''}${o.value === value ? ' on' : ''}`} aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  )
}
