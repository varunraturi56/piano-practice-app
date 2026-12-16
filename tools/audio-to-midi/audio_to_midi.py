"""Turns a solo piano recording into a two-track MIDI file for the practice app.

Steps: decode the audio to WAV with the Mac's own afconvert, transcribe it
with Transkun, guess the hands, then write the right hand as track 1 and the
left hand as track 2. Pedal messages are dropped and the first note is put
at 0.5 s.
"""

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import mido

sys.path.insert(0, str(Path(__file__).parent))  # so `-I` runs still find hands.py

from hands import MIDDLE_C, Note, assign_hands  # noqa: E402

LEAD_IN_SECONDS = 0.5
TICKS_PER_BEAT = 480
TEMPO_MICROSECONDS = 500_000  # 120 beats a minute, so one second is 960 ticks
TICKS_PER_SECOND = TICKS_PER_BEAT * 1_000_000 / TEMPO_MICROSECONDS


def decode_to_wav(audio_path: Path, wav_path: Path) -> None:
    """afconvert ships with macOS, so no ffmpeg is needed."""
    subprocess.run(
        ["afconvert", "-f", "WAVE", "-d", "LEI16@44100", str(audio_path), str(wav_path)],
        check=True,
    )


def transcribe(wav_path: Path, midi_path: Path) -> None:
    transkun = Path(sys.executable).parent / "transkun"
    subprocess.run([str(transkun), str(wav_path), str(midi_path)], check=True)


def read_notes(midi_path: Path) -> list[Note]:
    """Reads every note with its real time in seconds. The first note lands at the lead-in time."""
    midi = mido.MidiFile(midi_path)
    notes: list[Note] = []
    sounding: dict[int, tuple[float, int]] = {}
    seconds = 0.0
    for message in midi:  # iterating a MidiFile gives times in seconds
        seconds += message.time
        if message.type == "note_on" and message.velocity > 0:
            sounding[message.note] = (seconds, message.velocity)
        elif message.type in ("note_on", "note_off") and message.note in sounding:
            start, velocity = sounding.pop(message.note)
            notes.append(Note(start, message.note, seconds - start, velocity))
    notes.sort(key=lambda note: (note.start, note.pitch))
    if notes:
        shift = LEAD_IN_SECONDS - notes[0].start
        for note in notes:
            note.start += shift
    return notes


def write_midi(notes: list[Note], path: Path) -> None:
    midi = mido.MidiFile(type=1, ticks_per_beat=TICKS_PER_BEAT)
    for hand, name in (("right", "Right hand"), ("left", "Left hand")):
        track = mido.MidiTrack()
        midi.tracks.append(track)
        track.append(mido.MetaMessage("track_name", name=name, time=0))
        if hand == "right":
            track.append(mido.MetaMessage("set_tempo", tempo=TEMPO_MICROSECONDS, time=0))
        events: list[tuple[int, int, mido.Message]] = []
        for note in notes:
            if note.hand != hand:
                continue
            start = round(note.start * TICKS_PER_SECOND)
            end = max(start + 1, round((note.start + note.duration) * TICKS_PER_SECOND))
            events.append((start, 1, mido.Message("note_on", note=note.pitch, velocity=note.velocity)))
            events.append((end, 0, mido.Message("note_off", note=note.pitch, velocity=0)))
        events.sort(key=lambda event: (event[0], event[1]))
        previous_tick = 0
        for tick, _, message in events:
            track.append(message.copy(time=tick - previous_tick))
            previous_tick = tick
    path.parent.mkdir(parents=True, exist_ok=True)
    midi.save(str(path))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audio", type=Path, help="recording of a solo piano (m4a, mp3, wav)")
    parser.add_argument("--out", type=Path, help="MIDI file to write (default: output/<name>.mid)")
    parser.add_argument(
        "--fixed-split",
        action="store_true",
        help="split the hands at middle C instead of following the music",
    )
    arguments = parser.parse_args()

    out_path = arguments.out or Path(__file__).parent / "output" / f"{arguments.audio.stem}.mid"
    with tempfile.TemporaryDirectory() as work_dir:
        wav_path = Path(work_dir) / "audio.wav"
        raw_path = Path(work_dir) / "raw.mid"
        decode_to_wav(arguments.audio, wav_path)
        transcribe(wav_path, raw_path)
        notes = read_notes(raw_path)
    if arguments.fixed_split:
        for note in notes:
            note.hand = "right" if note.pitch >= MIDDLE_C else "left"
    else:
        assign_hands(notes)
    write_midi(notes, out_path)
    right_count = sum(note.hand == "right" for note in notes)
    print(f"Notes: {len(notes)} ({right_count} right, {len(notes) - right_count} left)")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
