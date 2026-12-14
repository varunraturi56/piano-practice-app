"""Writes notes to a two-track MIDI file. Track 1 is the right hand, track 2 is the left."""

from pathlib import Path

import mido

from notes import Note

TICKS_PER_BEAT = 480
TEMPO_MICROSECONDS = 500_000  # 120 beats a minute, so one second is 960 ticks
TICKS_PER_SECOND = TICKS_PER_BEAT * 1_000_000 / TEMPO_MICROSECONDS
VELOCITY = 80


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
            events.append((start, 1, mido.Message("note_on", note=note.pitch, velocity=VELOCITY, channel=0)))
            events.append((end, 0, mido.Message("note_off", note=note.pitch, velocity=0, channel=0)))
        events.sort(key=lambda event: (event[0], event[1]))
        previous_tick = 0
        for tick, _, message in events:
            track.append(message.copy(time=tick - previous_tick))
            previous_tick = tick
    path.parent.mkdir(parents=True, exist_ok=True)
    midi.save(str(path))
