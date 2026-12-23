"""Takes a recording apart: its singer, drums, bass and the rest, and the notes of each.

Run by Orfeo (electron/songPrep.ts) with the Python of the Score Transcriber folder, whose
separators and note finders do the listening. Writes into a folder of its own:

    vocals.flac, drums.flac …   the parts; added up, they are the recording
    notes.mid                   one track per part, in the recording's own time
    about.json                  {"duration": seconds, "stems": [{"role", "file"}]}

What the files have to be is in docs/PREPARED-SONGS.md. Says how far it is on stdout, a line
of JSON at a time: {"at": 0.4}, or {"error": "too-long"}. Everything else goes to stderr.

    <tools>/.venv/bin/python song_parts.py --tools <tools> <recording> <folder>
    python3 song_parts.py --self-check
"""
from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import threading
from collections import Counter
from pathlib import Path

SR = 44100
LONGEST = 15 * 60          # seconds: a song, not an album or an audiobook
QUIET_DB = -45.0           # a part this far under the recording isn't there
PIANO_SHARE = 0.5          # the rest is called the piano when the piano plays at least this much of it
PPQ = 960

_out = sys.stdout
sys.stdout = sys.stderr    # the models print as they load; only the lines below are for Orfeo


def tell(**what) -> None:
    print(json.dumps(what), file=_out, flush=True)


# ── The bars ─────────────────────────────────────────────────────────────────────────────────
def bars_of(beats: list[float], downbeats: list[float], duration: float) -> tuple[int, float, list[float]]:
    """(beats in a bar, length of a beat, the bar lines from the start of the recording to its end).

    The tracker hears beats to about 20 ms. A song that keeps one tempo gets even bars from the
    line through all its beats; one that doesn't follows them, smoothed over eight beats."""
    import numpy as np
    if len(beats) < 8:
        return 4, 0.5, [2.0 * i for i in range(int(duration / 2) + 2)]
    t = np.asarray(sorted(beats), dtype=float)
    beat = float(np.median(np.diff(t)))
    number = [0]                                  # which beat each one is: a missed one leaves a gap
    keep = [t[0]]
    for x in t[1:]:
        step = round((x - keep[-1]) / beat)
        if step >= 1:
            number.append(number[-1] + step)
            keep.append(x)
    k, t = np.asarray(number, dtype=float), np.asarray(keep)
    slope, first = np.polyfit(k, t, 1)
    if np.abs(slope * k + first - t).max() > 0.035:
        near = [np.abs(k - x) <= 4 for x in k]
        t = np.array([np.polyval(np.polyfit(k[n], t[n], 1), x) if n.sum() > 2 else y for n, x, y in zip(near, k, t)])
        t = np.maximum.accumulate(t + np.arange(len(t)) * 1e-6)
        slopes = (t[min(8, len(t) - 1)] - t[0]) / (k[min(8, len(t) - 1)] - k[0]), (t[-1] - t[-min(9, len(t))]) / (k[-1] - k[-min(9, len(t))])

        def at(x: float) -> float:
            if x < k[0]:
                return t[0] + (x - k[0]) * slopes[0]
            if x > k[-1]:
                return t[-1] + (x - k[-1]) * slopes[1]
            return float(np.interp(x, k, t))
    else:
        def at(x: float) -> float:
            return slope * x + first

    down = [int(k[np.abs(t - d).argmin()]) for d in downbeats if np.abs(t - d).min() < beat / 2]
    lengths = Counter(b - a for a, b in zip(down, down[1:]) if 2 <= b - a <= 7)
    per_bar = lengths.most_common(1)[0][0] if lengths else 4
    phase = Counter(d % per_bar for d in down).most_common(1)[0][0] if down else 0
    n = phase - per_bar * (2 + int(k[0] + t[0] / beat) // per_bar + 1)
    lines = []
    while not lines or lines[-1] < duration:
        if at(n) > -0.02:
            lines.append(max(0.0, at(n)))
        n += per_bar
    return per_bar, beat, lines


# ── The notes, as a MIDI file ────────────────────────────────────────────────────────────────
def write_midi(path: Path, title: str, parts: list[tuple[str, int, int, list]], beats: list[float],
               downbeats: list[float], duration: float) -> None:
    """A note's time in the file is its time in the recording: the tempos stretch the bars to fit."""
    import mido
    per_bar, beat, lines = bars_of(beats, downbeats, duration)
    head = mido.MidiTrack([mido.MetaMessage("track_name", name=title, time=0)])
    events: list[tuple[int, object]] = []
    spans: list[tuple[float, int, int]] = []      # from (seconds, tick), microseconds a quarter
    tick, sec, said = 0, 0.0, (None, None)

    def span(until: float, quarters: int) -> None:
        nonlocal tick, sec, said
        tempo = max(1, min(0xFFFFFF, round((until - sec) / quarters * 1e6)))
        if said[0] != quarters:
            events.append((tick, mido.MetaMessage("time_signature", numerator=quarters, denominator=4)))
        # within 2 ms over the bar it's the same tempo: the next bar starts from where this one really ends
        if said[1] is None or abs(said[1] - tempo) * quarters > 2000:
            events.append((tick, mido.MetaMessage("set_tempo", tempo=tempo)))
        else:
            tempo = said[1]
        said = quarters, tempo
        spans.append((sec, tick, tempo))
        tick, sec = tick + quarters * PPQ, sec + quarters * tempo / 1e6

    if lines[0] > 0:                              # what's before the first bar line: a short bar
        span(lines[0], max(1, min(per_bar, round(lines[0] / beat))))
    for end in lines[1:]:
        span(end, per_bar)

    def tick_of(x: float) -> int:
        lo = 0
        for i, s in enumerate(spans):
            if s[0] > x:
                break
            lo = i
        start, at, tempo = spans[lo]
        return max(0, at + round((x - start) * 1e6 / tempo * PPQ))

    def fill(track, evs) -> None:
        last = 0
        for at, msg in sorted(evs, key=lambda e: (e[0], getattr(e[1], "type", "") == "note_on")):
            track.append(msg.copy(time=at - last))
            last = at

    fill(head, events)
    midi = mido.MidiFile(type=1, ticks_per_beat=PPQ)
    midi.tracks.append(head)
    for name, channel, program, notes in parts:
        track = mido.MidiTrack([mido.MetaMessage("track_name", name=name, time=0),
                                mido.Message("program_change", channel=channel, program=program, time=0)])
        evs = []
        for pitch, start, end, velocity in one_at_a_time_per_key(notes):
            on = tick_of(start)
            evs.append((on, mido.Message("note_on", channel=channel, note=pitch, velocity=velocity)))
            evs.append((max(on + 1, tick_of(end)), mido.Message("note_off", channel=channel, note=pitch, velocity=0)))
        fill(track, evs)
        midi.tracks.append(track)
    midi.save(str(path))


def one_at_a_time_per_key(notes: list) -> list:
    """A key can't go down while it's down: the note before ends there."""
    last: dict[int, list] = {}
    out = []
    for n in sorted((list(n) for n in notes), key=lambda n: (n[1], n[0])):
        before = last.get(n[0])
        if before and n[1] - before[1] < 0.03:
            before[2] = max(before[2], n[2])
            continue
        if before and before[2] > n[1]:
            before[2] = n[1]
        last[n[0]] = n
        out.append(n)
    return out


def single_line(notes: list) -> list:
    """A tune: one note at a time, each ending where the next begins."""
    out: list = []
    for n in sorted((list(n) for n in notes), key=lambda n: (n[1], -n[0])):
        if out and n[1] - out[-1][1] < 0.05:
            continue
        if out and out[-1][2] > n[1]:
            out[-1][2] = n[1]
        out.append(n)
    return out


# ── Taking it apart ──────────────────────────────────────────────────────────────────────────
def split(song, tools: Path, work: Path) -> dict:
    """The parts, each (samples, 2). What no separator claims is the rest, so together they're the song."""
    import numpy as np
    import soundfile as sf
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    vocals = None
    python = tools / ".venv-sep" / "bin" / "python"
    if python.exists():                           # the better separator for a singer, in an environment of its own
        mix, sung, band = work / "mix.wav", work / "sung.wav", work / "band.wav"
        sf.write(mix, song, SR, subtype="FLOAT")
        r = subprocess.run([str(python), str(tools / "separator_runner.py"), str(mix), str(sung), str(band)],
                           cwd=tools, stdin=subprocess.DEVNULL, stdout=sys.stderr, stderr=sys.stderr)
        if r.returncode == 0 and sung.exists():
            vocals, others = (sf.read(f, dtype="float32", always_2d=True)[0] for f in (sung, band))
            # each comes at a level of its own, so the two no longer add up to the song: find
            # the singer's own level again, or a copy of the singer stays behind in the band
            both = np.stack([vocals.ravel(), others.ravel()], 1)
            vocals = vocals * float(np.linalg.lstsq(both, song.ravel(), rcond=None)[0][0])
        for f in (mix, sung, band):
            f.unlink(missing_ok=True)
    tell(at=0.12)

    model = get_model("htdemucs")
    x = torch.from_numpy((song if vocals is None else song - vocals).T.copy())
    with torch.inference_mode():
        y = dict(zip(model.sources, apply_model(model, x[None], shifts=1, device="cpu")[0]))
    if vocals is None:
        vocals = y["vocals"].T.numpy()
    parts = {"vocals": vocals, "drums": y["drums"].T.numpy(), "bass": y["bass"].T.numpy()}
    loud = float(np.sqrt(np.mean(song ** 2))) + 1e-9
    parts = {role: p for role, p in parts.items() if 20 * math.log10(float(np.sqrt(np.mean(p ** 2))) / loud + 1e-9) > QUIET_DB}
    parts["rest"] = song - sum(parts.values()) if parts else song
    return parts


def piano_notes(audio) -> list:
    """Transkun, a note finder for the piano."""
    import moduleconf
    import numpy as np
    import soxr
    import torch
    import transkun
    here = Path(transkun.__file__).parent / "pretrained"
    conf = moduleconf.parseFromFile(str(here / "2.0.conf"))["Model"]
    model = conf.module.TransKun(conf=conf.config)
    saved = torch.load(here / "2.0.pt", map_location="cpu", weights_only=False)
    model.load_state_dict(saved.get("best_state_dict") or saved["state_dict"], strict=False)
    model.eval()
    y = audio if model.fs == SR else soxr.resample(audio, SR, model.fs)
    with torch.inference_mode():
        found = model.transcribe(torch.from_numpy(np.ascontiguousarray(y, dtype=np.float32)), discardSecondHalf=False)
    # the pedals come as notes below zero
    return [(int(n.pitch), float(n.start), max(float(n.start) + 0.02, float(n.end)), max(1, min(127, round(n.velocity)))) for n in found if n.pitch > 0]


def prepare(tools: Path, recording: Path, out: Path) -> None:
    os.environ.setdefault("HF_HUB_OFFLINE", "1")   # uses the models that are here, never fetches any
    sys.path.insert(0, str(tools))
    import numpy as np
    import soundfile as sf
    import torch
    import transcribe_score as ts
    import score_engraver as se
    import vocal_transcriber as vt

    song = ts.load_audio(recording, SR)[0].T
    duration = len(song) / SR
    if duration > LONGEST:
        tell(error="too-long")
        sys.exit(3)
    if float(np.abs(song).max(initial=0.0)) < 1e-3:
        tell(error="silent")
        sys.exit(3)
    tell(at=0.02)
    parts = split(song, tools, out)
    rest = parts.pop("rest")
    tell(at=0.3)

    mono = lambda p: np.ascontiguousarray(p.mean(1), dtype=np.float32)
    told = lambda notes: [(n.pitch, n.start, n.end, n.velocity) for n in notes]
    listen = ts.Transcriber("moe", torch.device("cpu"), overlap=False)
    tracks = []
    if "vocals" in parts:
        sung, _ = ts._transcribe_vocal_specialist(mono(parts["vocals"]), SR, "vocals", with_lyrics=False)
        tracks.append(("Vocals", 0, 53, single_line(told(sung))))
    tell(at=0.4)

    # what plays in the rest: is it the piano?
    heard = [n for n in listen(mono(rest), SR, lambda f: tell(at=round(0.4 + 0.25 * f, 3))) if not n.drum]
    ts.attach_audio_velocities(heard, mono(rest), SR)
    length = lambda ns: sum(n.end - n.start for n in ns)
    is_piano = length(heard) > 0 and length([n for n in heard if n.program < 8]) >= PIANO_SHARE * length(heard)
    print("[song parts] in the rest:", dict(Counter(n.program for n in heard)), "piano" if is_piano else "no piano")
    parts["piano" if is_piano else "other"] = rest
    # the part to learn: the piano, or without one everything the band plays, for a piano. Each
    # finder is the better one at its own: Transkun at a piano, YourMT3+ at everything else
    tracks.append(("Piano", 1, 0, piano_notes(rest) if is_piano else told(heard)))
    tell(at=0.75)

    if "bass" in parts:                           # one note at a time: the finder that follows a single line
        low = vt.segment_vocal_notes(mono(parts["bass"]), SR, is_vocal=False, fmin=28.0, fmax=400.0, min_note_sec=0.08)
        tracks.append(("Bass", 2, 33, single_line([(int(n["pitch"]), float(n["start"]), float(n["end"]), int(n.get("velocity", 80))) for n in low])))
    if "drums" in parts:
        hits = [n for n in listen(mono(parts["drums"]), SR, lambda f: tell(at=round(0.78 + 0.12 * f, 3))) if n.drum]
        ts.attach_audio_velocities(hits, mono(parts["drums"]), SR)
        tracks.append(("Drums", 9, 0, told(hits)))
    tell(at=0.9)

    beats, downbeats, _ = se.track_beats_upgraded(mono(song), SR, torch.device("cpu"))
    write_midi(out / "notes.mid", recording.stem, [t for t in tracks if t[3]], list(beats), list(downbeats), duration)
    stems = []
    for role in ("vocals", "piano", "drums", "bass", "other"):
        if role in parts:
            # shortcut: a part that peaks above full scale is clipped, turn all of them down if that's ever heard
            sf.write(out / f"{role}.flac", np.clip(parts[role], -1, 1), SR, subtype="PCM_16")
            stems.append({"role": role, "file": f"{role}.flac"})
    (out / "about.json").write_text(json.dumps({"duration": round(duration, 6), "stems": stems}))
    tell(at=1)


def stop_with_orfeo() -> None:
    while os.read(0, 1024):                       # not sys.stdin: Python can't end while a thread waits in that
        pass
    os._exit(4)


# ── What can be checked without the models ───────────────────────────────────────────────────
def self_check() -> None:
    import tempfile
    import mido

    def starts(beats, downs, duration, notes):
        with tempfile.TemporaryDirectory() as d:
            write_midi(Path(d) / "t.mid", "t", [("Piano", 1, 0, notes)], beats, downs, duration)
            now, out = 0.0, []
            for m in mido.MidiFile(str(Path(d) / "t.mid")):
                now += m.time
                if m.type == "note_on":
                    out.append(now)
            return out

    # an even song heard to 20 ms, a beat missed and one too many: one tempo, bars on the downbeats
    true = [0.56 + 0.72 * i for i in range(170)]
    beats = [round(b / 0.02) * 0.02 for i, b in enumerate(true) if i != 40] + [30.1]
    per_bar, _, lines = bars_of(beats, true[::4], 122)
    assert per_bar == 4 and all(abs(a - b) < 0.02 for a, b in zip(lines, true[::4])), lines[:4]
    notes = [(60 + i % 12, 0.1 + 0.37 * i, 0.3 + 0.37 * i, 80) for i in range(300)]
    assert max(abs(a - n[1]) for a, n in zip(starts(beats, true[::4], 122, notes), notes)) < 0.002
    # a waltz that slows down, starting on its last beat
    slow, now = [], 0.3
    for i in range(120):
        slow.append(now)
        now += 0.45 + 0.002 * i
    per_bar, _, lines = bars_of(slow, slow[1::3], now)
    assert per_bar == 3 and all(abs(a - b) < 0.03 for a, b in zip(lines, slow[1::3])), lines[:4]
    notes = [(60, x + 0.05, x + 0.2, 80) for x in slow]
    assert max(abs(a - n[1]) for a, n in zip(starts(slow, slow[1::3], now, notes), notes)) < 0.002
    # no beat to be heard: plain bars, the notes still where they were
    assert abs(starts([], [], 9, [(60, 3.21, 4, 80)])[0] - 3.21) < 0.002
    assert single_line([(60, 0, 2, 80), (64, 1, 3, 80), (67, 1.02, 3, 80)]) == [[60, 0, 1, 80], [64, 1, 3, 80]]
    assert one_at_a_time_per_key([(60, 0, 2, 80), (60, 1, 3, 80)]) == [[60, 0, 1, 80], [60, 1, 3, 80]]
    print("[song parts] self-check passed")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-check", action="store_true")
    ap.add_argument("--with-orfeo", action="store_true", help="stop when Orfeo, at the other end of stdin, is gone")
    ap.add_argument("--tools", type=Path)
    ap.add_argument("recording", type=Path, nargs="?")
    ap.add_argument("folder", type=Path, nargs="?")
    a = ap.parse_args()
    if a.with_orfeo:
        threading.Thread(target=stop_with_orfeo, daemon=True).start()
    if a.self_check:
        self_check()
    elif a.tools and a.recording and a.folder:
        prepare(a.tools.resolve(), a.recording.resolve(), a.folder.resolve())
    else:
        ap.error("--tools, a recording and a folder are needed")
