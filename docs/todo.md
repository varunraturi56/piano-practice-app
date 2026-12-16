# Handoff (updated 2026-12-16)

## What changed
- App built and live at https://varunraturi56.github.io/piano-practice-app/ (all ten plan tasks done).
- Video to MIDI tool in `tools/video-to-midi/` (run with `uv run python video_to_midi.py input/<file>.mp4`).
- Hand maps set hands section by section (`hand-maps/interstellar.json` is the worked example).
- App lights the keys it plays. Played notes ring until the next pedal change, guessed from the bass line (`src/practice/pedal.ts`).
- More menu fits the phone (two columns, scrolls), Sound is a drop-down, and Zoom makes the bars taller while the whole keyboard stays put (`src/render/zoom.ts`).
- Volume drop-down in the more menu (Normal to Loudest, default Loud) with a limiter (`src/output/master_volume.ts`).
- Video tool takes pale bars (`--min-saturation`, `--min-value`). Numb and Boulevard of Broken Dreams converted with hands from the two colours.
- Page zoom on tablets blocked, the song list reloads itself when a new version is out (`src/update_check.ts`), and shows a version label.
- Six recorded instruments plus the plain tone, chosen with Sound in the more menu (FluidR3 GM, CC BY 3.0, credited).

## What is verified
- 114 app tests and 29 tool tests pass. Type check, build and deploy pass.
- Interstellar MIDI (2,051 notes) matches the sheet in about 45 of 114 bars checked, and hands match in one bar per section.
- In the browser on the Mac: wait mode, loop, menu, lit keys, all 180 sound files load.
- Varun confirmed on the Samsung phone: the MIDI file loads and the song plays.

## Not verified
- Bluetooth MIDI with the FP-10 on the phone, and the piano playing the other hand.
- How the ring length and each instrument sound (no audio check possible from Claude).
- Whether Loud is loud enough on the iPad, and whether Loudest crackles.
- Numb (1,030 notes) and Boulevard (880 notes) checked against a few video frames only, no sheet. Page zoom fix not tried on a real iPad.
- Offline launch of the installed app, and `.musicxml` or `.mxl` in the Android file picker.

## Next
- Varun to test Bluetooth or USB with the connection test page, then wait mode. Tune the pedal guess and volumes after he listens.
- Known gap: the first E of Interstellar is missing (video fades in). Open ideas: a Listen button, a visual-reviewer pass, seven deferred minor review items.
- Later: audio to MIDI for loud and soft, PDF to MusicXML, vault project page.
