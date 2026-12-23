import { AudioLines, Drum, Ear, Hand, Hourglass, MicVocal, Minus, Music, Music2, Music3, Music4, Piano, Plus, Rabbit, RotateCcw, Snail, Turtle, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useMidiSettings } from '../../store/midiSettings'
import { keyboardConnected, setHearMine, usePractice, type PracticeHand } from '../../practice/practiceMode'
import { useRecording, type Voice } from '../../audio/recording'
import { chooseLevel, setSpeed, useSimple, type Speed } from '../../simple/simpleView'
import { MOST_NUDGE, NUDGE, nudge, resetNudge, setHeard, setHelp, usePlayAlong, type Help } from '../../simple/playAlong'
import type { Level } from '../../simple/levels'
import { t } from '../../utils/i18n'
import Tooltip from '../Tooltip'
import Choice from './Choice'
import Tray from './Tray'
import { useLetter } from './useLetter'

// ── Under the keys: how you play, and what you hear ──────────────────────────
// On the left what makes the song easier or harder, each button showing what's
// chosen now; on the right who plays along, one press each.

const Hands = ({ hand, size = 26 }: { hand: PracticeHand; size?: number }) => (
  <span style={{ display: 'flex', gap: 1 }}>
    <Hand size={size} strokeWidth={1.8} fill={hand === 'R' ? 'none' : 'var(--hand-lh)'} opacity={hand === 'R' ? 0.35 : 1} style={{ transform: 'scaleX(-1)' }} />
    <Hand size={size} strokeWidth={1.8} fill={hand === 'L' ? 'none' : 'var(--hand-rh)'} opacity={hand === 'L' ? 0.35 : 1} />
  </span>
)
/** What a note says on it, as it looks on a note */
const Note = ({ children }: { children?: ReactNode }) => <span className="simple-note">{children}</span>

const LEVEL: Record<Level, { label: () => string; icon: LucideIcon }> = {
  tune: { label: () => t`Just the tune`, icon: Music2 },
  easy: { label: () => t`Easy`, icon: Music3 },
  full: { label: () => t`All the notes`, icon: Music4 },
}
const SPEED: Record<Speed, { label: () => string; icon: LucideIcon }> = {
  50: { label: () => t`Slow`, icon: Snail },
  75: { label: () => t`Medium`, icon: Turtle },
  100: { label: () => t`Full speed`, icon: Rabbit },
}
const VOICE: Record<Voice, { label: () => string; icon: LucideIcon }> = {
  vocals: { label: () => t`Singer`, icon: MicVocal },
  band: { label: () => t`Band`, icon: Drum },
  piano: { label: () => t`Piano`, icon: Piano },
  song: { label: () => t`The song`, icon: Music },
}

function Switch({ on, label, icon: Icon, tip, disabled, onChange }: { on: boolean; label: string; icon: LucideIcon; tip: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <Tooltip title={label} description={tip}>
      <button className={`simple-tool switch${on ? ' on' : ''}`} aria-pressed={on} disabled={disabled} onClick={() => onChange(!on)}>
        <Icon size={26} strokeWidth={1.8} aria-hidden /><span>{label}</span>
      </button>
    </Tooltip>
  )
}

export default function SimpleDock() {
  const song = useSimple(s => s.song)!
  const speed = useSimple(s => s.speed)
  const { hand, onlyHand, waitOn, hearMine } = usePractice()
  const { level, help, heard, hasBand, matched } = usePlayAlong()
  const { state, voices } = useRecording()
  const letterOf = useLetter()
  useMidiSettings(s => s.devices)
  const plugged = keyboardConnected()
  const LevelIcon = LEVEL[level].icon, SpeedIcon = SPEED[speed].icon
  const real = state === 'ready' ? voices : state === 'loading' ? null : hasBand ? (['band'] as Voice[]) : []
  const off = matched[song.key]?.nudge ?? 0
  const pick = <T,>(set: (v: T) => void, close: () => void) => (v: T) => { set(v); close() }

  return (
    <div className="simple-dock">
      <div className="simple-tools">
        <Tray name={t`Notes`} value={LEVEL[level].label()} icon={<LevelIcon size={26} strokeWidth={1.8} aria-hidden />} stay>
          {close => <>
            <h3>{t`How many notes`}</h3>
            <Choice<Level> name={t`How many notes`} value={level} onPick={pick(chooseLevel, close)} options={(Object.keys(LEVEL) as Level[]).map(v => { const I = LEVEL[v].icon; return { value: v, label: LEVEL[v].label(), icon: <I size={30} strokeWidth={1.8} /> } })} />
            <h3>{t`Written on them`}</h3>
            <Choice<Help> name={t`Written on them`} value={help} onPick={pick(setHelp, close)} options={[
              { value: 'fingers', label: t`Fingers`, icon: <Note>3</Note> },
              { value: 'letters', label: t`Letters`, icon: <Note>{letterOf(64)}</Note> },
              { value: 'none', label: t`Nothing`, icon: <Note /> },
            ]} />
          </>}
        </Tray>
        {!onlyHand && (
          <Tray name={t`Your hands`} value={hand === 'L' ? t`Left hand` : hand === 'R' ? t`Right hand` : t`Both hands`} icon={<Hands hand={hand} />}>
            {close => <Choice<PracticeHand> name={t`Your hands`} value={hand} onPick={pick(v => usePractice.setState({ hand: v }), close)} options={[
              { value: 'L', label: t`Left`, icon: <Hands hand="L" /> },
              { value: 'B', label: t`Both`, icon: <Hands hand="B" /> },
              { value: 'R', label: t`Right`, icon: <Hands hand="R" /> },
            ]} />}
          </Tray>
        )}
        <Tray name={t`Speed`} value={SPEED[speed].label()} icon={<SpeedIcon size={28} strokeWidth={1.8} aria-hidden />}>
          {close => <Choice<Speed> name={t`Speed`} value={speed} onPick={pick(setSpeed, close)} options={([50, 75, 100] as Speed[]).map(v => { const I = SPEED[v].icon; return { value: v, label: SPEED[v].label(), icon: <I size={30} strokeWidth={1.8} /> } })} />}
        </Tray>
        <Switch label={t`Wait for me`} icon={Hourglass} on={plugged && waitOn} disabled={!plugged} onChange={on => usePractice.setState({ waitOn: on })}
          tip={plugged ? t`The song stops at your next notes until you play them.` : t`Plug in a USB or Bluetooth piano, and the song can wait for your notes.`} />
      </div>
      <div className="simple-tools" role="group" aria-label={t`What you hear`}>
        {real?.map(v => (
          <Switch key={v} label={VOICE[v].label()} icon={VOICE[v].icon} on={heard[v]} onChange={on => setHeard(v, on)}
            tip={v === 'vocals' ? t`The singer in the recording.` : v === 'piano' ? t`The piano in the recording. Turn it off and be the pianist yourself.` : v === 'song' ? t`The real recording.` : t`Drums, bass and everything else.`} />
        ))}
        <Switch label={t`My notes`} icon={Ear} on={hearMine} onChange={setHearMine} tip={t`Orfeo plays your notes along with you. Turn it off to play them all by yourself.`} />
        {state === 'ready' && (
          <Tray small stay name={t`Music and notes together`} icon={<AudioLines size={24} strokeWidth={1.8} aria-hidden />}>
            {() => <>
              <h3>{t`Is the music early or late?`}</h3>
              <div className="simple-nudge">
                <button className="simple-tool" disabled={off <= -MOST_NUDGE} onClick={() => nudge(song.key, -NUDGE)}><Minus size={26} aria-hidden /><span>{t`Music later`}</span></button>
                <output>{off === 0 ? t`Together` : off > 0 ? t`${off.toFixed(2)} s sooner` : t`${(-off).toFixed(2)} s later`}</output>
                <button className="simple-tool" disabled={off >= MOST_NUDGE} onClick={() => nudge(song.key, NUDGE)}><Plus size={26} aria-hidden /><span>{t`Music sooner`}</span></button>
              </div>
              {off !== 0 && <button className="simple-btn quiet" onClick={() => resetNudge(song.key)}><RotateCcw size={18} aria-hidden />{t`As it was`}</button>}
            </>}
          </Tray>
        )}
      </div>
    </div>
  )
}
