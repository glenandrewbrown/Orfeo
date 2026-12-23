# Prepared songs

A prepared song is a recording that Orfeo can play along to: the recording taken
apart into stems (the singer, the piano, the band), with notes that run in time
with it. The [simple view](ARCHITECTURE.md#simple-view) plays it. Anything that
writes these files prepares a song; nothing else needs to be told.

## On disk

For a recording `Song.flac` in the Library:

```text
Song.flac                      the recording, never changed
Song.mid                       its notes
Orfeo/Stems/Song/vocals.flac   one file per stem
                 piano.flac
                 drums.flac …
Orfeo/Stems/Song/song.json     what's there, written last
```

- The notes are found by name: the same name, in the same folder.
- `Orfeo/Stems/` is never read as songs.
- A folder without `song.json` isn't finished, and is ignored.

## song.json

```json
{
  "orfeoSong": 1,
  "recording": "Song.flac",
  "notes": "Song.mid",
  "duration": 129.883,
  "stems": [
    { "role": "vocals", "file": "vocals.flac" },
    { "role": "piano", "file": "piano.flac" }
  ]
}
```

| Field | Meaning |
|---|---|
| `orfeoSong` | `1`. A higher number is left alone. |
| `recording` | The recording's file name. Parts made from another file with the same stem name aren't used. |
| `notes` | The notes' file name (optional, for reference). |
| `duration` | The recording's length in seconds. |
| `stems` | `role` is one of `vocals`, `piano`, `drums`, `bass`, `guitar`, `other`, each at most once. `file` is a name in the same folder. |
| `sync` | Optional. `[[notesSeconds, recordingSeconds], …]`, rising in both. Only for notes that weren't made from this recording. |

Other fields are ignored, so a tool can add its own.

## Stems

- Each is exactly as long as the recording and starts at the same sample.
- FLAC or WAV. MP3 and AAC add silence at the start, which moves the timing.
- Together they add up to the recording: Orfeo plays the stems instead of it,
  never on top of it.

## Notes

- A note's time in seconds is its time in the recording.
- The tempo map follows the song's real beats, with bar 1 on a downbeat. The bar
  lines and the sheet music come from it.
- One track per stem, named after it (`Vocals`, `Piano`, `Bass`, `Drums`).
  `Vocals` is a single line: the easiest level is made from it.
- Write the notes as they are. Orfeo makes the easier levels when the song opens
  (`src/simple/levels.ts`).

`src/simple/songParts.ts` has the types and reads the file.

## How Orfeo makes them

`electron/songPrep.ts` runs `tools/song-parts/song_parts.py`, one song at a time,
in the background. The listening is done by the Score Transcriber folder: Python
environments and models, about 6 GB, that aren't part of Orfeo. Orfeo looks for it

1. where a grown-up said it is (Grown-ups › *Set up notes for recordings*), then
2. in its settings folder, as `song-tools` (the folder itself, or a link to it).

Without it a recording is a song to listen to, as before.

| Step | What does it |
|---|---|
| Singer | Mel-Band RoFormer (`separator_runner.py`), else Demucs |
| Drums and bass | Demucs (`htdemucs`) |
| Everything else | What's left of the recording, so the parts add up to it. Called `piano` when the piano plays at least half of it, else `other` |
| Tune | SwiftF0 and FCPE, one note at a time (the bass too) |
| Piano | Transkun when there's a piano, else YourMT3+: what the band plays, for a piano |
| Bars | MD-Beat-This, on the whole recording |

- Songs up to 15 minutes. A song of two minutes takes three to four on an M3 Max.
- The script stops when Orfeo does. What it made so far is dropped, and *Get the
  notes* on the song starts it again.
- Notes and parts that were there already are never written over.
- `python3 tools/song-parts/song_parts.py --self-check` checks the bars and the
  timing without the models.
