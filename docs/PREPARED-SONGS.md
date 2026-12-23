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
