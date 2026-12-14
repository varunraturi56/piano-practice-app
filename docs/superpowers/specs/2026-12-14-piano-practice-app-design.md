# Piano practice app: design

Date: 2026-12-14. Status: approved by Varun on 2026-12-14.

## What it is and why

A personal tool for learning songs on a Roland FP-10. A phone sits on the music stand and shows the notes falling onto a keyboard. The app listens to the piano and waits until the right keys are pressed. The aim is to learn a song by playing along at my own pace, with a screen that is simple to follow.

## Goals

- Load a song and show falling notes over an on-screen keyboard.
- Wait mode. The song only moves on when the right key or chord is pressed.
- Practise right hand, left hand, or both. The app plays or mutes the other hand.
- Loop a section and slow the tempo.
- Readable at arm's length on a phone held sideways.
- Start simple, then improve.

## Not in version 1

- Scoring of timing or accuracy.
- Accounts, a backend, an app store listing.
- iPad support. Revisit only if the phone screen proves too small to learn from.
- Sheet music notation, finger numbers.
- Video to MIDI and PDF to MusicXML. These come later as separate tools on the Mac.

## What would make it a failure

- A screen too busy or too small to read while playing.
- Wait mode that feels fussy, for example refusing a chord because the notes landed a moment apart.
- A look copied from an existing app.

## Constraints

- Piano: Roland FP-10. Bluetooth MIDI now, USB cable later. Both deliver the same note on and note off messages, so the app treats them the same.
- Use device: Samsung Android phone, Chrome, landscape, on the music stand.
- Build device: university Mac with no admin rights. Node through nvm, per user. Never sudo. The Mac cannot sit near the piano, so it is for building and testing only.
- No reuse of Midiano code (no licence) or Sightread code (GPL-3.0). Permissive libraries only (MIT, BSD, Apache).

## Approaches considered

| Approach | For | Against |
|---|---|---|
| Web app in Chrome, installable to the home screen (chosen) | No Android Studio, no admin rights, same code runs on the Mac for testing, Web MIDI is built into Chrome | Needs HTTPS hosting, Bluetooth on Android is unproven |
| Native Android app (Kotlin) | Best Bluetooth MIDI control | Needs Android Studio, a new language, and cannot be tested in a Mac browser |
| Web app wrapped as an Android package | Looks like a store app | Extra tooling for no gain on a personal app |

Decision (Claude's call, Varun asked to be told what to follow): the installable web app. If Android Bluetooth turns out not to work in Chrome, the USB cable is the fallback, and a native wrapper is the second fallback.

## Technical choices (Claude's calls)

- TypeScript with Vite. No UI framework. One screen for the song list, one for practice.
- Falling notes and keyboard drawn on a Canvas 2D element.
- MIDI file reading with `@tonejs/midi` (MIT).
- MusicXML read with the browser's own XML parser. `fflate` (MIT) to unzip `.mxl` files.
- Songs stored on the device in IndexedDB. Nothing leaves the phone.
- Hosted as a static site on GitHub Pages, because Web MIDI needs HTTPS. A service worker makes it work offline and installable.
- Screen Wake Lock so the phone does not sleep during practice.
- Unit tests with Vitest for the parts with no screen (song model, wait engine, hand split).

## How it works

### Song model

Every source (MIDI now, MusicXML later) is turned into one plain list of notes. Each note has a pitch, a start time, a length, a loudness and a hand. Everything after loading uses only this list, so new song sources never touch the practice code.

### Steps

Notes of the practised hand or hands that start together (within 30 ms) form one step. A step is a single note or a chord.

### Wait mode

1. The song scrolls at the chosen tempo.
2. When the next step reaches the play line, the song freezes.
3. The step is done when every pitch in it has been pressed fresh since the step became the current one, and all of them are down at the same moment. Order does not matter. There is no time limit between the first and last key.
4. A step becomes the current one as soon as the step before it is done. Pressing it early is accepted, and the song glides forward to it. So I can play faster than the scroll, never slower than I need.
5. A wrong key flashes red on the keyboard. It does not block, undo or count anything.
6. Note length and release are ignored.

### The other hand

When practising one hand, the other hand's notes are played by the app as they cross the play line, and they freeze with the song. A mute switch turns them off. Sound goes to the FP-10 over MIDI out, so the piano plays them in its own voice. If no piano is connected, a simple built-in browser sound is used.

### Hand split

- Two-track MIDI. First track is the right hand, second is the left. A "swap hands" button covers files that have it the other way round.
- One-track MIDI. Split at middle C to start, then tap a note to move it to the other hand. The fix is saved with the song.
- MusicXML. Top staff is right, bottom staff is left.

### Input

One small interface with three sources behind it: Web MIDI (the piano), on-screen keys, and computer keys. The wait engine cannot tell them apart. This allows testing on the Mac without the piano.

### Loop and tempo

- Tempo from 25% to 100% in steps of 5.
- Loop by marking a start and an end bar on the progress strip. Reaching the end jumps back to the start.

### Practice screen

- Landscape. Note area on top, keyboard at the bottom, a play line between them.
- The keyboard shows only the song's range, rounded out to whole octaves, at least three octaves. All 88 keys would be too narrow on a phone.
- Two colours, one per hand, used the same way on bars and keys.
- Few controls: hand choice, tempo, loop, play or pause, back to songs, connection status.
- The visual direction is picked from three mockups in `docs/mockups/`.

## Settled after review (Claude's calls)

- **Files with more than two tracks.** On load, the app lists the tracks with their note counts. I pick one for the right hand and one for the left. Drum tracks (channel 10) and unpicked tracks are dropped. Two-track files skip this screen.
- **Recorded performances.** Chord notes in these land further apart than in tidy files. The grouping window is one constant (start at 40 ms) that can be tuned. Tidy, quantised files are the expected input.
- **Other hand when I play ahead.** Its notes in the skipped stretch are played in order during the short glide, not dropped.
- **Other hand during a freeze.** Notes already sounding ring for their written length, then stop. Nothing new starts until the song moves.
- **Wait switch.** A "wait" toggle sits with the controls, on by default. Off gives plain play-along at tempo, which is also what build step 3 produces.
- **Sound for the practised hand.** The app makes none when the piano is connected, since the piano sounds itself. With on-screen or computer keys, the built-in sound plays what is pressed.
- **Sustain pedal (Varun's decision).** Keep it simple. Varun holds the pedal himself while practising. The app ignores pedal messages from the piano and from song files, and sends none.
- **Loop points.** Set by tapping "start here" and "end here" at the current position, snapped to the nearest step. No bar lines are needed, so files with wrong or missing bars still loop.
- **When the look is chosen.** Before build step 2, from the three mockups, so the keyboard and note area are drawn once. Colours and sizes still live in one theme file.

## Decided by Varun on 2026-12-14

- **Look.** Night Stage (`docs/mockups/practice-screen-night-stage.html`). Fix the cut-off song title when building it.
- **Hosting.** GitHub Pages with a public repository. Songs never leave the phone.
- **Design approved.** Build may start.

## Risks to check first

| Risk | How we check | Fallback |
|---|---|---|
| Chrome on Android may not see the FP-10 over Bluetooth | Build step 1, a test page that prints incoming notes | A free helper app that opens the Bluetooth link, then the USB cable |
| Bluetooth adds 10 to 30 ms delay | Not a problem for wait mode | None needed |
| Phone screen too small to learn from | Use it for a week | iPad route |

## Build order

Each step ends with something to try by hand.

1. **Connection test page.** Lists MIDI devices and prints each note pressed. Hosted so the phone can open it. Test: Mac over Bluetooth, then the phone.
2. **Keyboard and input.** Keyboard on screen. Keys light up from the piano, from taps and from computer keys.
3. **Load a MIDI file and watch it.** Pick a file, see the notes fall at tempo, hear it. No waiting yet.
4. **Wait mode.** The song stops at each step until the right keys are down. Wrong keys flash.
5. **Hands.** Right, left or both. The other hand plays through the piano or is muted. Swap hands button.
6. **Tempo and loop.**
7. **Song list.** Songs saved on the phone and reopened later.
8. **The chosen look, install to home screen, offline, screen stays awake.**
9. **One-track MIDI.** Split by pitch and tap to fix.
10. **MusicXML files.**

Later, each as its own small project: video to MIDI script, PDF to MusicXML with Audiveris or oemer, iPad.

## Left to the builder

File layout, canvas drawing details, the exact built-in sound, the look of the song list screen, test structure.
