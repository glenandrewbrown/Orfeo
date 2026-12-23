import { Rabbit, Snail, Turtle } from 'lucide-react'
import { setSpeed, useSimple, type Speed } from '../../simple/simpleView'
import { t } from '../../utils/i18n'
import Choice from './Choice'

/** How fast: a snail, a turtle, a rabbit (half, three quarters, the song's own speed) */
export default function SpeedChoice() {
  const speed = useSimple(s => s.speed)
  return (
    <Choice<Speed> name={t`Speed`} value={speed} onPick={setSpeed} options={[
      { value: 50, label: t`Slow`, icon: <Snail size={28} strokeWidth={1.8} /> },
      { value: 75, label: t`Medium`, icon: <Turtle size={28} strokeWidth={1.8} /> },
      { value: 100, label: t`Full speed`, icon: <Rabbit size={28} strokeWidth={1.8} /> },
    ]} />
  )
}
