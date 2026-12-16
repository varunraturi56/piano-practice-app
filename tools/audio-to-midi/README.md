# Audio to MIDI

Turns a recording of a solo piano into a MIDI file for the practice app.
Use it when a song has no falling-notes video. It runs on the Mac only.

It uses Transkun (MIT licence), a piano transcription model. The first
`uv sync` downloads about 950 MB of packages into `.venv/`.

## Use

Put the recording anywhere on the Mac, then run this from this folder.

```bash
uv run python -I audio_to_midi.py ../video-to-midi/input/hai-apna-dil.m4a
```

The MIDI file lands in `output/`. A three minute song takes about 25 seconds.

## What you get and what you do not

| Thing | Result |
|---|---|
| Notes and timing | Heard from the sound, so expect a few wrong or missing notes |
| Loud and soft | Kept (the video tool cannot do this) |
| Hands | Guessed. The split line follows the music so chords stay in one hand. Fix the rest with Edit hands. `--fixed-split` goes back to a line at middle C |
| Pedal | Removed, the app ignores it |
| Singing, drums, other instruments | Not supported. Piano only |

The file is decoded with `afconvert`, which ships with macOS, so ffmpeg
is not needed. Recordings and MIDI files are never committed.
