# Handoff (updated 2026-12-15)

## What changed
- App built and live at https://varunraturi56.github.io/piano-practice-app/ (all ten plan tasks done).
- Video to MIDI tool in `tools/video-to-midi/` (run with `uv run python video_to_midi.py input/<file>.mp4`).
- Hand maps set hands section by section (`hand-maps/interstellar.json` is the worked example).
- App lights the keys it plays. Played notes ring until the next pedal change, guessed from the bass line (`src/practice/pedal.ts`).
- More menu fits the phone (two columns, scrolls), Sound is a drop-down, and Zoom makes the bars taller while the whole keyboard stays put (`src/render/zoom.ts`).
- Six recorded instruments plus the plain tone, chosen with Sound in the more menu (FluidR3 GM, CC BY 3.0, credited).

## What is verified
- 110 app tests and 27 tool tests pass. Type check, build and deploy pass.
- Interstellar MIDI (2,051 notes) matches the sheet in about 45 of 114 bars checked, and hands match in one bar per section.
- In the browser on the Mac: wait mode, loop, menu, lit keys, all 180 sound files load.
- Varun confirmed on the Samsung phone: the MIDI file loads and the song plays.

## Not verified
- Bluetooth MIDI with the FP-10 on the phone, and the piano playing the other hand.
- How the ring length and each instrument sound (no audio check possible from Claude).
- Black-key and two-colour reading in the video tool on a real video.
- Offline launch of the installed app, and `.musicxml` or `.mxl` in the Android file picker.

## Next
- Varun to test Bluetooth with the connection test page, then wait mode on Interstellar.
- Tune the pedal guess (`BASS_WINDOW_MS`, `MAX_RING_MS`) and sound volumes after he listens.
- Idea: set loud and soft per section from the sheet, since every note now has the same strength.
- Known gap: the first E of Interstellar is missing because the video fades in.
- Open ideas: a one-tap Listen button, a visual-reviewer pass, the seven deferred minor review items.
- Later: PDF to MusicXML, iPad, vault project page.
