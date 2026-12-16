"""Turns a solo piano recording into a MIDI file for the practice app.

Steps: decode the audio to WAV with the Mac's own afconvert, transcribe it
with Transkun, then tidy the result (no pedal messages, first note at 0.5 s).
"""

import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import mido

LEAD_IN_SECONDS = 0.5
PEDAL_CONTROLS = {64, 66, 67}


def decode_to_wav(audio_path: Path, wav_path: Path) -> None:
    """afconvert ships with macOS, so no ffmpeg is needed."""
    subprocess.run(
        ["afconvert", "-f", "WAVE", "-d", "LEI16@44100", str(audio_path), str(wav_path)],
        check=True,
    )


def transcribe(wav_path: Path, midi_path: Path) -> None:
    transkun = Path(sys.executable).parent / "transkun"
    subprocess.run([str(transkun), str(wav_path), str(midi_path)], check=True)


def tidy(raw_path: Path, out_path: Path) -> int:
    """Drops pedal messages and moves the first note to the lead-in time."""
    midi = mido.MidiFile(raw_path)
    lead_in_ticks = int(mido.second2tick(LEAD_IN_SECONDS, midi.ticks_per_beat, 500000))
    note_count = 0
    for track in midi.tracks:
        kept, carried_ticks, seen_note = [], 0, False
        for message in track:
            carried_ticks += message.time
            if message.type == "control_change" and message.control in PEDAL_CONTROLS:
                continue
            is_note_start = message.type == "note_on" and message.velocity > 0
            if is_note_start and not seen_note:
                carried_ticks, seen_note = lead_in_ticks, True
            note_count += is_note_start
            kept.append(message.copy(time=carried_ticks))
            carried_ticks = 0
        track[:] = kept
    midi.save(out_path)
    return note_count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audio", type=Path, help="recording of a solo piano (m4a, mp3, wav)")
    parser.add_argument("--out", type=Path, help="MIDI file to write (default: output/<name>.mid)")
    arguments = parser.parse_args()

    out_path = arguments.out or Path(__file__).parent / "output" / f"{arguments.audio.stem}.mid"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as work_dir:
        wav_path = Path(work_dir) / "audio.wav"
        raw_path = Path(work_dir) / "raw.mid"
        decode_to_wav(arguments.audio, wav_path)
        transcribe(wav_path, raw_path)
        note_count = tidy(raw_path, out_path)
    print(f"Notes: {note_count}")
    print(f"Wrote {out_path}")


if __name__ == "__main__":
    main()
