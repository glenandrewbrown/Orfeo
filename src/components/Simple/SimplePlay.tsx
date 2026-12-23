import { useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, House, LoaderCircle, Music, Pause, Play, RotateCcw, SkipBack, Star } from 'lucide-react'
import { useStore } from '../../store'
import { useMidiSettings } from '../../store/midiSettings'
import { usePlayback } from '../../hooks/usePlayback'
import { usePractice, keyboardConnected, type PracticeView } from '../../practice/practiceMode'
import { endHold } from '../../practice/waiting'
import { onTake, useWaiting } from '../../practice/listen'
import { useRecording } from '../../audio/recording'
import { cancelCountIn, isCountingIn } from '../../utils/countInRunner'
import { backToSongs, openSong, useSimple } from '../../simple/simpleView'
import { eachFrame } from '../../simple/songClock'
import { starsFor, Tally } from '../../simple/stars'
import { t } from '../../utils/i18n'
import ScoreView, { type ScoreLook } from '../Practice/ScoreView'
import { CountInOverlay } from '../CountInOverlay'
import SongPicture, { useTold } from './SongPicture'
import SongBar from './SongBar'
import Choice from './Choice'
import FallingNotes from './FallingNotes'
import SheetStrip, { markHands, PLAIN, SHEET, useSheetHelp } from './SheetStrip'
import SimpleDock from './SimpleDock'
import SimpleKeys from './SimpleKeys'
import { useSimpleKeys } from './useSimpleKeys'

// ── Playing a song ───────────────────────────────────────────────────────────
// The sheet music over the falling notes over the keys, all three at the same
// place in the song (simple/songClock.ts), with the real recording when there is
// one. Practice mode is underneath (practice/practiceMode.ts).

const Bars = ({ size = 24 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="3" y="3" width="5" height="10" rx="1.6" /><rect x="9.5" y="9" width="5" height="12" rx="1.6" /><rect x="16" y="5" width="5" height="7" rx="1.6" /></svg>
)
const BothIcon = () => (
  <svg width={24} height={24} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M3 3.6h18M3 6.6h18M3 9.6h18" stroke="currentColor" strokeWidth="1.3" fill="none" /><rect x="3" y="13" width="5" height="6" rx="1.5" /><rect x="9.5" y="15" width="5" height="7" rx="1.5" /><rect x="16" y="13" width="5" height="4.5" rx="1.5" /></svg>
)

export default function SimplePlay() {
  const song = useSimple(s => s.song)!
  const title = useTold(song).title ?? song.title
  const duration = useStore(s => s.midi?.duration ?? 0)
  const now = useStore(s => s.currentTime)
  const holding = useWaiting(s => s.holding)
  const playing = useStore(s => s.playbackState === 'playing') || holding
  const view = usePractice(s => s.view)
  const recording = useRecording(s => s.state)
  useMidiSettings(s => s.devices)
  const plugged = keyboardConnected()
  const { play, pause, seek, seekAndPlay } = usePlayback()

  // played to its end: again, or another one?
  const endedAt = useStore(s => s.songEndedAt)
  const [endSeen, setEndSeen] = useState(endedAt)
  const ended = endedAt !== endSeen && !playing

  // the keyboard is gone: nothing can play the notes the song waits for
  useEffect(() => { if (!plugged && holding) endHold(false) }, [plugged, holding])

  const loading = recording === 'loading'
  const playPause = () => {
    if (loading) return
    setEndSeen(endedAt)
    if (isCountingIn()) { cancelCountIn(); return }
    if (holding) { endHold(false); return }
    if (playing) { pause(); return }
    if (duration && now >= duration - 0.05) seekAndPlay(0); else void play()
  }
  const goTo = (to: number, go = playing) => { setEndSeen(endedAt); if (holding) endHold(false); if (go) seekAndPlay(to); else seek(to) }
  const again = () => goTo(0, true)
  useSimpleKeys(playPause)

  // pressing a bar of the sheet music goes there
  const latest = useRef(goTo)
  latest.current = goTo
  const help = useSheetHelp()
  const look = useMemo<ScoreLook>(() => ({
    written: { ...PLAIN, fingering: help.fingering }, letters: help.letters,
    colours: { paper: '#ffffff', ...SHEET }, barRoom: 400, lines: h => (h > 760 ? 3 : 2),
    follow: draw => eachFrame(draw), onSeek: at => latest.current(at), onDrawn: markHands,
  }), [help])

  // what's been played, for the stars at the end
  const [tally] = useState(() => new Tally())
  useEffect(() => onTake(e => tally.take(e)), [tally])

  const wasPlaying = useRef<boolean | null>(null)
  return (
    <>
      <div className="simple-bar app-no-drag">
        <div className="simple-now">
          <button className="simple-btn" onClick={backToSongs}><House size={24} aria-hidden />{t`Songs`}</button>
          <SongPicture song={song} size={68} />
          <strong>{title}</strong>
        </div>
        <button className="simple-round" aria-label={t`Back to the start`} onClick={() => goTo(0)}><SkipBack size={26} fill="currentColor" /></button>
        <button className="simple-play" aria-label={loading ? t`Getting the music ready` : playing ? t`Pause` : t`Play`} aria-disabled={loading} onClick={playPause}>
          {loading ? <LoaderCircle size={40} className="simple-spin" />
            : playing ? <Pause size={40} fill="currentColor" strokeWidth={0} /> : <Play size={40} fill="currentColor" strokeWidth={0} style={{ marginLeft: 6 }} />}
        </button>
        <div className="simple-end">
          <YourTurn />
          {song.audio && (recording === null || recording === 'failed') && (
            <button className="simple-round" aria-label={t`Listen to the recording`} title={t`Listen to the recording`} onClick={() => { void openSong(song, 'listen') }}><Headphones size={26} /></button>
          )}
          <Choice<PracticeView> name={t`What you see`} wide value={view} onPick={v => usePractice.setState({ view: v })} options={[
            { value: 'roll', label: t`Notes`, icon: <Bars /> },
            { value: 'split', label: t`Both`, icon: <BothIcon /> },
            { value: 'score', label: t`Sheet`, icon: <Music size={22} aria-hidden /> },
          ]} />
        </div>
      </div>
      <div className="simple-where">
        <SongBar at={now} length={duration}
          onMove={to => {
            if (wasPlaying.current === null) { wasPlaying.current = playing; if (holding) endHold(false); if (playing) pause() }
            useStore.setState({ currentTime: to })
          }}
          onSet={to => { const go = wasPlaying.current ?? playing; wasPlaying.current = null; goTo(to, go) }} />
      </div>
      <div className={`simple-stage ${view}`}>
        {view === 'split' && <SheetStrip onSeek={goTo} />}
        {view === 'score' ? <div className="simple-page"><ScoreView look={look} /></div> : <div className="simple-fall"><FallingNotes /></div>}
        <CountInOverlay />
        {ended && <TheEnd played={plugged ? tally.count() : null} onAgain={again} />}
      </div>
      <SimpleKeys />
      <SimpleDock />
    </>
  )
}

/** The song has been waiting a while: what it waits for, and a way on without it (a
 *  beginner may not know why the music stopped; and some sound cards look like a piano) */
function YourTurn() {
  const at = useWaiting(s => (s.holding ? s.at : null))
  const [late, setLate] = useState<number | null>(null)
  useEffect(() => {
    if (at === null) return
    const id = setTimeout(() => setLate(at), 1800)
    return () => clearTimeout(id)
  }, [at])
  if (at === null || late !== at) return null
  return (
    <div className="simple-turn" role="status">
      <span><b>{t`Your turn!`}</b>{t`Play the shining keys`}</span>
      <button className="simple-btn" onClick={() => { usePractice.setState({ waitOn: false }); useStore.setState({ playbackState: 'playing' }) }}>{t`Don't wait`}</button>
    </div>
  )
}

/** The song is over: notes rain down, and stars for whoever played along */
function TheEnd({ played: now, onAgain }: { played: { right: number; missed: number } | null; onAgain: () => void }) {
  const song = useSimple(s => s.song)!
  const [played] = useState(now)   // as it stood when the song ended
  const stars = played ? starsFor(played.right, played.missed) : 0
  return (
    <div className="simple-over">
      <Rain />
      <div>
        {stars ? (
          <div className="simple-stars" role="img" aria-label={t`${stars} of 3 stars`}>
            {[1, 2, 3].map(n => <Star key={n} size={n === 2 ? 150 : 112} className={n <= stars ? 'won' : ''} style={{ animationDelay: `${n * 200}ms` }} />)}
          </div>
        ) : <SongPicture song={song} size={176} />}
        <h2>{stars === 3 ? t`Fantastic!` : stars === 2 ? t`Well played!` : stars === 1 ? t`Good going!` : t`The end!`}</h2>
        {!!stars && <p>{t`${played!.right} of ${played!.right + played!.missed} notes played`}</p>}
        <div style={{ display: 'flex', gap: 14 }}>
          <button className="simple-btn main" onClick={onAgain}><RotateCcw size={24} aria-hidden />{t`Again`}</button>
          <button className="simple-btn" onClick={backToSongs}><House size={24} aria-hidden />{t`Songs`}</button>
        </div>
      </div>
    </div>
  )
}

const RAIN = Array.from({ length: 34 }, (_, i) => {
  const some = (n: number) => (Math.sin((i + 1) * n) + 1) / 2   // scattered, and the same each time
  return { left: `${(i + some(12.9)) / 34 * 100}%`, height: 34 + some(4.7) * 66, animationDelay: `${some(78.2) * 1100}ms`, animationDuration: `${1500 + some(37.7) * 1100}ms` }
})
/** One shower of falling notes, in both hands' colours */
const Rain = () => <div className="simple-rain" aria-hidden>{RAIN.map((style, i) => <i key={i} style={style} />)}</div>
