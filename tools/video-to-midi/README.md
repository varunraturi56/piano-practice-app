# Video to MIDI

Turns a falling-notes piano tutorial video into a two-track MIDI file for the piano practice app.
Track 1 is the right hand and track 2 is the left hand.

You supply the video file yourself. Videos and MIDI files are never committed.

## Use

Put the video in `input/`, then run this from the `tools/video-to-midi` folder.

```bash
uv run python video_to_midi.py input/song.mp4 --start 0:05 --end 4:30
```

| Option | What it does |
|---|---|
| `--start`, `--end` | The part of the video with one clean play-through. Leaves out talking and repeats. |
| `--split-at E4` | For one-colour videos. This note and everything above it is the right hand. |
| `--hand-map hand-maps/song.json` | Sets the hands section by section. Best result when you have the sheet music. |
| `--min-saturation 40 --min-value 110` | For videos with pale or dull bars. The defaults (150 and 185) suit bright, strongly coloured bars. |
| `--min-note-ms 50` | Drops specks from grid lines when the bar thresholds are lowered. |
| `--end 3:05` | Stops before an end screen. |
| `--out` | Where to write the MIDI file. Default is `output/<video name>.mid`. |
| `--reference-row` | The pixel row where bars are read, if the default picks a bad spot. |
| `--keyboard-row` | The pixel row used to find the black keys, if hands cover the default. |

It writes three files to `output/`.

- `<name>.mid` is the song.
- `<name>_keys.png` shows the keys it found. Red dots must sit on black keys and blue dots on white keys. The green line is where bars are read.
- `<name>_roll.png` shows every note found, coloured by hand.

## How it works

1. It finds the keyboard from the 36 black keys, then places all 88 keys.
2. On every frame it checks which key columns have a bright coloured bar, on a strip of rows above the keyboard.
3. It measures how fast the bars fall, and stitches the strips into one piano roll with a time step of a few milliseconds. This keeps the tiny gaps between repeated notes.
4. It reads notes from the roll, splits them into hands, and writes the MIDI file.

## Worked examples

| Video | Command | Result |
|---|---|---|
| One bar colour, bright bars | `uv run python -I video_to_midi.py input/interstellar.mp4 --hand-map hand-maps/interstellar.json` | 2,051 notes, hands from the map |
| Two colours, pale bars, end screen | `uv run python -I video_to_midi.py input/numb.mp4 --min-saturation 40 --min-value 110 --min-note-ms 50 --end 3:05` | 1,030 notes, hands from the colours |
| Same channel, another song | `uv run python -I video_to_midi.py input/boulevard-of-broken-dreams.mp4 --min-saturation 40 --min-value 110 --min-note-ms 50 --end 2:49` | 880 notes, hands from the colours |
| Same channel, end screen at another time | `uv run python -I video_to_midi.py input/got.mp4 --min-saturation 40 --min-value 110 --min-note-ms 50 --end 1:42` | 548 notes (Apologize uses `--end 2:42`, 833 notes) |

## Hand split

| Video | Method |
|---|---|
| Two bar colours | By colour. The colour with the higher notes is the right hand. |
| `--hand-map` given | Section by section, from the file. This wins over everything else. |
| One colour, `--split-at` given | Fixed split at that note. |
| One colour, no option | A guess that follows where each hand has been playing. |

Fix any wrong notes in the app with **Edit hands**.

### Hand map file

A list of sections. Each one applies from its `from` time (seconds in the MIDI file) until the next.

```json
[
  {"from": 0, "split_at": "E4"},
  {"from": 143.72, "right_from": "A4", "left_up_to": "C5"},
  {"from": 172.5, "right_from": "B2", "left_up_to": "A2", "left_also": ["E4"]}
]
```

| Key | Meaning |
|---|---|
| `split_at` | This note and above is the right hand. |
| `right_from`, `left_up_to` | Use these when the hands share some keys. In the shared keys, a note is right hand if a lower note starts with it. Otherwise it is left hand. |
| `left_also` | Notes the left hand crosses over to play. |

`hand-maps/interstellar.json` is a worked example.

## Limits

- The video needs a full 88-key keyboard that does not move.
- A black key played together with the white key right next to it is missed.
- Black-key and two-colour reading are covered by tests on made-up frames only. The first real video used (one colour, white keys only) did not exercise them.
- Bright effects that reach the reading row can add false notes. Move `--reference-row` higher if that happens.

## Tests

```bash
uv run pytest
```
