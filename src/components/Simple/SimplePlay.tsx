import { useEffect, useRef, useState } from 'react'
import { ChartNoAxesGantt, Ear, Hand, Headphones, Hourglass, House, Music, Pause, Play, RotateCcw, SkipBack } from 'lucide-react'
import { useStore } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { usePlayback } from '../../hooks/usePlayback'
import { usePractice, keyboardConnected, setHearMine, type PracticeHand, type PracticeView } from '../../practice/practiceMode'
import { endHold } from '../../practice/waiting'
import { useWaiting } from '../../practice/listen'
import { cancelCountIn, isCountingIn } from '../../utils/countInRunner'
import { backToSongs, openSong, useSimple } from '../../simple/simpleView'
import { t } from '../../utils/i18n'
import PianoRoll from '../PianoRoll/PianoRoll'
import ScoreView from '../Practice/ScoreView'
import Keyboard from '../Keyboard/Keyboard'
import { CountInOverlay } from '../CountInOverlay'
import Tooltip from '../Tooltip'
import SongPicture, { useTold } from './SongPicture'
import SongBar from './SongBar'
import Choice from './Choice'
import SpeedChoice from './SpeedChoice'
import { useSimpleKeys } from './useSimpleKeys'

// ── Playing a song ───────────────────────────────────────────────────────────
// Practice mode underneath (practice/practiceMode.ts), with a handful of its
// controls: which hand, how fast, notes or sheet music, whether the song waits
// for you, and whether your own part is heard too.
const Hands = ({ left, right }: { left?: boolean; right?: boolean }) => (
  <span style={{ display: 'flex', gap: 2 }}>
    {left && <Hand size={28} strokeWidth={1.6} fill="var(--hand-lh)" style={{ transform: 'scaleX(-1)' }} />}
    {right && <Hand size={28} strokeWidth={1.6} fill="var(--hand-rh)" />}
  </span>
)

export default function SimplePlay() {
  const song = useSimple(s => s.song)!
  const title = useTold(song).title ?? song.title
  const duration = useStore(s => s.midi?.duration ?? 0)
  const now = useStore(s => s.currentTime)
  const holding = useWaiting(s => s.holding)
  const playing = useStore(s => s.playbackState === 'playing') || holding
  const { hand, onlyHand, view, waitOn, hearMine } = usePractice()
  useMidiSettings(s => s.devices)
  const plugged = keyboardConnected()
  const { play, pause, seek, seekAndPlay } = usePlayback()

  // played to its end: again, or another one?
  const endedAt = useStore(s => s.songEndedAt)
  const [endSeen, setEndSeen] = useState(endedAt)
  const ended = endedAt !== endSeen && !playing

  // the keyboard is gone: nothing can play the notes the song waits for
  useEffect(() => { if (!plugged && holding) endHold(false) }, [plugged, holding])

  const playPause = () => {
    setEndSeen(endedAt)
    if (isCountingIn()) { cancelCountIn(); return }
    if (holding) { endHold(false); return }
    if (playing) { pause(); return }
    if (duration && now >= duration - 0.05) seekAndPlay(0); else void play()
  }
  const again = () => { setEndSeen(endedAt); if (holding) endHold(false); seekAndPlay(0) }
  useSimpleKeys(playPause)

  const wasPlaying = useRef<boolean | null>(null)
  return (
    <>
      <div className="simple-bar app-no-drag">
        <div className="simple-now">
          <button className="simple-btn" onClick={backToSongs}><House size={26} />{t`Songs`}</button>
          <SongPicture song={song} size={56} />
          <strong>{title}</strong>
        </div>
        <button className="simple-round" aria-label={t`Back to the start`} onClick={() => { if (playing) again(); else seek(0) }}><SkipBack size={26} fill="currentColor" /></button>
        <button className="simple-play" aria-label={playing ? t`Pause` : t`Play`} onClick={playPause}>
          {playing ? <Pause size={36} fill="currentColor" strokeWidth={0} /> : <Play size={36} fill="currentColor" strokeWidth={0} style={{ marginLeft: 5 }} />}
        </button>
        <div className="simple-end">
          {song.audio && (
            <button className="simple-round" aria-label={t`Listen to the recording`} title={t`Listen to the recording`} onClick={() => { void openSong(song, 'listen') }}><Headphones size={26} /></button>
          )}
          <Choice<PracticeView> name={t`What you see`} wide value={view === 'score' ? 'score' : 'roll'} onPick={v => usePractice.setState({ view: v })} options={[
            { value: 'roll', label: t`Notes`, icon: <ChartNoAxesGantt size={24} style={{ transform: 'rotate(90deg)' }} /> },
            { value: 'score', label: t`Sheet`, icon: <Music size={24} /> },
          ]} />
        </div>
      </div>
      <div style={{ padding: '0 20px', flexShrink: 0 }}>
        <SongBar at={now} length={duration}
          onMove={to => {
            if (wasPlaying.current === null) { wasPlaying.current = playing; if (holding) endHold(false); if (playing) pause() }
            useStore.setState({ currentTime: to })
          }}
          onSet={to => { const go = wasPlaying.current ?? playing; wasPlaying.current = null; setEndSeen(endedAt); if (go) seekAndPlay(to); else seek(to) }} />
      </div>
      <div data-piano-roll-area style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <PianoRoll />
        {view === 'score' && <ScoreView />}
        <CountInOverlay />
        {ended && (
          <div className="simple-over">
            <div>
              <SongPicture song={song} size={128} />
              <h2>{t`The end!`}</h2>
              <div style={{ display: 'flex', gap: 14 }}>
                <button className="simple-btn main" onClick={again}><RotateCcw size={24} />{t`Again`}</button>
                <button className="simple-btn" onClick={backToSongs}><House size={24} />{t`Songs`}</button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="simple-tools">
        {!onlyHand && (
          <Choice<PracticeHand> name={t`Your hands`} value={hand} onPick={v => usePractice.setState({ hand: v })} options={[
            { value: 'L', label: t`Left`, icon: <Hands left /> },
            { value: 'B', label: t`Both`, icon: <Hands left right /> },
            { value: 'R', label: t`Right`, icon: <Hands right /> },
          ]} />
        )}
        <SpeedChoice />
        <div className="simple-choice">
          <Tooltip title={t`Wait for me`} description={plugged ? t`The song stops at your next notes until you play them.` : t`Plug in a USB or Bluetooth piano, and the song can wait for your notes.`}>
            <button className={`simple-opt${plugged && waitOn ? ' on' : ''}`} aria-pressed={plugged && waitOn} disabled={!plugged} onClick={() => usePractice.setState({ waitOn: !waitOn })}>
              <Hourglass size={26} strokeWidth={1.8} />{t`Wait`}
            </button>
          </Tooltip>
          <Tooltip title={t`Hear my part`} description={t`Orfeo plays your notes along with you. Turn it off to play them all by yourself.`}>
            <button className={`simple-opt${hearMine ? ' on' : ''}`} aria-pressed={hearMine} onClick={() => setHearMine(!hearMine)}>
              <Ear size={26} strokeWidth={1.8} />{t`Hear it`}
            </button>
          </Tooltip>
        </div>
      </div>
      <Keyboard />
    </>
  )
}
