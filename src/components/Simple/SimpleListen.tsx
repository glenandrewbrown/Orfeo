import { useEffect, useRef, useState } from 'react'
import { House, LoaderCircle, Pause, Piano, Play, SkipBack } from 'lucide-react'
import { useStore } from '../../store'
import { audioMime } from '../../utils/songFiles'
import { backToSongs, openSong, useSimple } from '../../simple/simpleView'
import { t } from '../../utils/i18n'
import Keyboard from '../Keyboard/Keyboard'
import SongPicture, { useTold } from './SongPicture'
import SongBar from './SongBar'
import SpeedChoice from './SpeedChoice'
import { useSimpleKeys } from './useSimpleKeys'

// ── Listening to a song ──────────────────────────────────────────────────────
// The recording itself, slower if you like (at the same pitch), with the keys
// there to find the tune on. A song that has notes too has a way to them.
export default function SimpleListen() {
  const song = useSimple(s => s.song)!
  const speed = useSimple(s => s.speed)
  const volume = useStore(s => s.masterVolume)
  const { title = song.title, artist } = useTold(song)
  const audio = useRef<HTMLAudioElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'broken'>('loading')
  const [playing, setPlaying] = useState(false)
  const [at, setAt] = useState(0)
  const [length, setLength] = useState(0)
  const [src, setSrc] = useState<string | null>(null)
  const file = song.audio!

  useEffect(() => {
    let here = true, url: string | null = null
    void window.electronAPI.readRecording(file.path).catch(() => null).then(bytes => {
      if (!here) return
      if (!bytes) { setState('broken'); return }
      url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: audioMime(file.name) }))
      setSrc(url)
    })
    return () => { here = false; if (url) URL.revokeObjectURL(url) }
  }, [file.path, file.name])
  useEffect(() => {
    const a = audio.current
    if (!a) return
    a.preservesPitch = true
    a.defaultPlaybackRate = a.playbackRate = speed / 100
    a.volume = volume
  }, [speed, volume, src])
  // the bar moves smoothly: the player itself only says where it is four times a second
  useEffect(() => {
    if (!playing) return
    let id = requestAnimationFrame(function tick() { setAt(audio.current?.currentTime ?? 0); id = requestAnimationFrame(tick) })
    return () => cancelAnimationFrame(id)
  }, [playing])

  const playPause = () => {
    const a = audio.current
    if (!a || state !== 'ready') return
    if (a.paused) void a.play().catch(() => setState('broken')); else a.pause()
  }
  const go = (sec: number) => { if (audio.current) audio.current.currentTime = sec; setAt(sec) }
  useSimpleKeys(playPause)

  return (
    <>
      <div className="simple-bar app-no-drag"><button className="simple-btn" onClick={backToSongs}><House size={26} />{t`Songs`}</button></div>
      <div className="simple-listen">
        <SongPicture song={song} size="min(300px, 38vh)" />
        <div className="simple-listen-side">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h1>{title}</h1>
            {artist && <p>{artist}</p>}
          </div>
          {state === 'broken'
            ? <p role="alert">{t`This recording won't play. Try adding it as an MP3 or WAV file.`}</p>
            : <>
              <SongBar at={at} length={length} onMove={go} onSet={go} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <button className="simple-play" disabled={state !== 'ready'} aria-label={playing ? t`Pause` : t`Play`} onClick={playPause}>
                  {state === 'loading' ? <LoaderCircle size={34} className="simple-spin" />
                    : playing ? <Pause size={36} fill="currentColor" strokeWidth={0} /> : <Play size={36} fill="currentColor" strokeWidth={0} style={{ marginLeft: 5 }} />}
                </button>
                <button className="simple-round" aria-label={t`Back to the start`} onClick={() => go(0)}><SkipBack size={26} fill="currentColor" /></button>
                <SpeedChoice />
              </div>
            </>}
          {song.notes
            ? <button className="simple-btn" style={{ alignSelf: 'flex-start' }} onClick={() => { void openSong(song, 'play') }}><Piano size={26} />{t`Play the notes`}</button>
            : <p>{t`No notes to follow yet. Find the tune on the keys!`}</p>}
        </div>
        {src && (
          <audio ref={audio} src={src} preload="auto"
            onLoadedMetadata={e => { setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0); setState('ready') }}
            onDurationChange={e => setLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
            onError={() => setState('broken')}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); go(0) }} />
        )}
      </div>
      <Keyboard />
    </>
  )
}
