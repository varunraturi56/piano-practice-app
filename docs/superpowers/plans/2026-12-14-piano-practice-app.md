# Piano Practice App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable web app for Chrome on Android that shows falling notes, listens to a Roland FP-10 over Web MIDI, and waits for the right keys.

**Architecture:** Every song source becomes one plain `Song` (a list of notes). Pure, tested logic (`steps`, `WaitEngine`, `Transport`) knows nothing about the screen. Input and sound sit behind two small interfaces, so the piano, on-screen keys and computer keys are interchangeable. One canvas draws the Night Stage look from a single theme file.

**Tech Stack:** TypeScript, Vite, Vitest, Canvas 2D, Web MIDI API, Web Audio API, IndexedDB, `@tonejs/midi` (MIT), `fflate` (MIT, Task 10 only), `vite-plugin-pwa` (MIT), GitHub Pages through GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-14-piano-practice-app-design.md`. Look: `docs/mockups/practice-screen-night-stage.html`.

## Global Constraints

- University Mac with no admin rights. Node 24 through nvm is already installed. Never use `sudo`.
- Permissive licences only (MIT, BSD, Apache). No code from Midiano or Sightread.
- No backend. Song files never leave the device.
- Target is Chrome on Android in landscape, 915 x 412 first. Tap targets at least 48 px.
- Sustain pedal is ignored everywhere. The app sends no pedal messages.
- Folders in kebab-case. TypeScript files in snake_case. TypeScript identifiers in camelCase.
- UK English in all visible text and docs. No em dashes or en dashes in prose. No colons mid-sentence in prose.
- Vite `base` is `/piano-practice-app/`. No hardcoded absolute paths.
- Commit after every task. Never commit song files (`*.mid`, `*.musicxml`, `*.mxl` are git-ignored outside `tests/fixtures/`).
- Chord grouping window is 40 ms. Tempo range is 25% to 100% in steps of 5. Keyboard shows the song's range rounded out to whole octaves, at least three octaves.

## Review Focus

1. A corrupt file or a MIDI file with no notes. Expect a plain message on the song list, no crash. (Task 3)
2. Web MIDI missing or permission refused. Expect a clear status line, and on-screen keys still work. (Task 2)
3. The piano drops off Bluetooth mid-song. Expect the status to show "not connected" and to recover by itself when the piano returns. (Task 2)
4. The same pitch in two steps running, with the key still held from the first. Expect the second step to need a fresh press. (Task 4)
5. A loop with no steps inside it, or with the end before the start. Expect the loop to be refused, and playback to carry on. (Task 6)

## File Structure

```
index.html                      app shell
public/connection-test.html     Task 1 test page, plain JS, no build
src/main.ts                     switches between song list and practice screen
src/song/song_model.ts          Song, SongNote, Hand, Step, PracticeHands types
src/song/midi_loader.ts         MIDI bytes to Song, track listing
src/song/musicxml_loader.ts     MusicXML text to Song (Task 10)
src/song/steps.ts               buildSteps
src/song/hand_split.ts          splitByPitch, swapHands, moveNote
src/practice/wait_engine.ts     which keys are due, is the step done
src/practice/transport.ts       position, tempo, wait, glide, loop, other-hand notes
src/input/note_input.ts         NoteInput interface and InputHub
src/input/midi_input.ts         Web MIDI in, connection status
src/input/key_input.ts          computer keys
src/output/note_output.ts       NoteOutput interface
src/output/midi_output.ts       Web MIDI out to the piano
src/output/synth_output.ts      Web Audio fallback sound
src/render/theme.ts             Night Stage colours and sizes
src/render/keyboard_layout.ts   key rectangles for a pitch range
src/render/practice_canvas.ts   draws notes, play line, keyboard; taps to pitches
src/storage/song_store.ts       IndexedDB save, list, load, delete
src/ui/practice_screen.ts       canvas plus controls
src/ui/song_list_screen.ts      list, file picker, track picker
tests/**                        mirrors src, plus tests/fixtures/*.mid built in code
.github/workflows/deploy.yml    build, test, publish to Pages
```

Shared types, defined in Task 3 and used everywhere:

```ts
export type Hand = 'right' | 'left';
export type PracticeHands = 'right' | 'left' | 'both';
export interface SongNote { id: number; pitch: number; startMs: number; durationMs: number; velocity: number; hand: Hand; }
export interface Song { id: string; title: string; durationMs: number; notes: SongNote[]; } // notes sorted by startMs
export interface Step { index: number; timeMs: number; pitches: number[]; noteIds: number[]; }
```

Times are milliseconds at 100% tempo, with the file's own tempo changes already applied.

---

### Task 1: Project, hosting and connection test page

**Files:** Create `package.json`, `vite.config.ts`, `tsconfig.json`, `.gitignore`, `index.html`, `src/main.ts`, `public/connection-test.html`, `.github/workflows/deploy.yml`, `README.md`, `CLAUDE.md`.

**Produces:** a live HTTPS address, `npm run dev`, `npm test`, `npm run build`.

- [ ] **Step 1:** `git init`, branch `main`. Scaffold Vite with TypeScript by hand (no template leftovers). Add Vitest. `npm test` runs one placeholder test and passes.
- [ ] **Step 2:** Write `public/connection-test.html`. One page, plain JS. A "Connect" button calls `navigator.requestMIDIAccess()`. It lists every input and output by name, updates on `statechange`, and prints each note on and note off with pitch name, velocity and time. If Web MIDI is missing or refused, it says so in plain words. A "Send test note" button plays middle C on each output for half a second.
- [ ] **Step 3:** `index.html` shows the app name and a link to the test page.
- [ ] **Step 4:** Write `deploy.yml`. On push to `main`, run `npm ci`, `npm test`, `npm run build`, then publish `dist` with `actions/deploy-pages`.
- [ ] **Step 5:** Create the public GitHub repository `piano-practice-app`, push, enable Pages with the Actions source. Verify the test page loads at the Pages address.
- [ ] **Step 6:** Commit. Message `feat: project scaffold and MIDI connection test page`.

**Hand test for Varun:** open the test page in Chrome on the Mac with the piano on Bluetooth, then on the phone. Report which devices show notes.

### Task 2: Keyboard on screen and three inputs

**Files:** Create `src/render/theme.ts`, `src/render/keyboard_layout.ts`, `src/render/practice_canvas.ts`, `src/input/note_input.ts`, `src/input/midi_input.ts`, `src/input/key_input.ts`, `src/output/note_output.ts`, `src/output/synth_output.ts`, `src/ui/practice_screen.ts`. Tests `tests/render/keyboard_layout.test.ts`, `tests/input/note_input.test.ts`.

**Produces:**

```ts
// keyboard_layout.ts
export interface KeyRect { pitch: number; isBlack: boolean; x: number; width: number; }
export function keyboardRange(lowPitch: number, highPitch: number): { low: number; high: number }; // low is a C, high is a C, span at least 36 semitones
export function layoutKeys(low: number, high: number, widthPx: number): KeyRect[];
export function pitchAt(keys: KeyRect[], x: number, y: number, keyboardHeight: number): number | null; // black keys win in the top 60%

// note_input.ts
export type NoteListener = (event: { type: 'on' | 'off'; pitch: number }) => void;
export interface NoteInput { start(listener: NoteListener): void; stop(): void; }
export class InputHub implements NoteInput { add(input: NoteInput): void; /* merges all inputs, one listener */ }

// midi_input.ts
export type MidiStatus = 'unsupported' | 'denied' | 'not_connected' | 'connected';
export class MidiInput implements NoteInput { onStatus(cb: (status: MidiStatus, deviceName: string | null) => void): void; }

// note_output.ts
export interface NoteOutput { noteOn(pitch: number, velocity: number): void; noteOff(pitch: number): void; allOff(): void; }
```

- [ ] **Step 1:** Failing tests for `keyboardRange` (60 to 64 gives 48 to 84; 30 to 90 gives 24 to 96), `layoutKeys` (48 to 84 has 22 white keys, all inside the width, black keys narrower) and `pitchAt` (a tap on the upper part of a black key returns the black key).
- [ ] **Step 2:** Implement until they pass.
- [ ] **Step 3:** Failing tests for `InputHub` with two fake inputs. Events from both reach the one listener. `stop` stops both.
- [ ] **Step 4:** Implement `InputHub`, `MidiInput`, `KeyInput`. `MidiInput` treats note on with velocity 0 as note off, ignores every other message type including pedal, listens on all inputs, and re-attaches on `statechange` (Review Focus 2 and 3; test the message parsing and the status changes with a fake `MIDIAccess`). `KeyInput` maps the row `A W S E D F T G Y H U J K` to C4 upwards.
- [ ] **Step 5:** `theme.ts` holds every colour and size from the Night Stage mockup. `practice_canvas.ts` draws the keyboard and lit keys, and turns pointer events into note on and off. `synth_output.ts` is a simple triangle-wave voice per note with a short fade, started on the first tap.
- [ ] **Step 6:** `practice_screen.ts` wires them. Keys light in the right-hand colour from any input. The status pill shows the MIDI status in words. With no piano, pressed keys sound through the synth.
- [ ] **Step 7:** `npm test` passes. Check at 915 x 412 in the browser. Commit `feat: on-screen keyboard with piano, touch and computer-key input`.

**Hand test:** piano keys, taps and computer keys all light the same on-screen keys.

### Task 3: Load a MIDI file and watch it play

**Files:** Create `src/song/song_model.ts`, `src/song/midi_loader.ts`, `src/practice/transport.ts`, `src/ui/song_list_screen.ts`. Modify `practice_canvas.ts`, `practice_screen.ts`, `main.ts`. Tests `tests/song/midi_loader.test.ts`, `tests/practice/transport.test.ts`, helper `tests/fixtures/make_midi.ts`.

**Produces:**

```ts
// midi_loader.ts
export interface TrackInfo { index: number; name: string; noteCount: number; isDrums: boolean; }
export function listTracks(bytes: ArrayBuffer): TrackInfo[];            // only tracks with notes
export function loadMidi(bytes: ArrayBuffer, title: string, rightTrack: number, leftTrack: number | null): Song;
export class SongLoadError extends Error {}

// transport.ts
export class Transport {
  constructor(song: Song);
  positionMs: number; tempo: number; playing: boolean;
  onAutoNote: (note: SongNote) => void;   // a note the app should sound
  tick(elapsedMs: number): void;          // advances positionMs by elapsedMs * tempo while playing
  seek(positionMs: number): void;
}
```

- [ ] **Step 1:** `make_midi.ts` builds small MIDI files in memory with `@tonejs/midi`. Failing tests. A two-track file gives right-hand notes from the first track and left from the second, sorted by `startMs`. A file at 120 bpm puts the second crotchet at 500 ms. Drum tracks are flagged. Garbage bytes throw `SongLoadError`. A file with no notes throws `SongLoadError` with the message "This file has no notes." (Review Focus 1).
- [ ] **Step 2:** Implement `listTracks` and `loadMidi`. With `leftTrack` null, all notes are right hand for now (Task 9 splits them).
- [ ] **Step 3:** Failing tests for `Transport`. At tempo 0.5, `tick(1000)` moves 500 ms. Every note whose `startMs` lies in the stretch just crossed is passed to `onAutoNote` once. It stops at `durationMs`.
- [ ] **Step 4:** Implement `Transport`.
- [ ] **Step 5:** Song list screen with a file picker (`.mid`, `.midi`). If the file has more than two note tracks, show a track picker with name and note count per track, one choice for each hand. `SongLoadError` shows as a message on the list.
- [ ] **Step 6:** Canvas draws falling bars. Bar bottom reaches the play line at `startMs`. Three seconds of music are visible. Colour by hand. Play and pause button. `onAutoNote` goes to the synth with a note off after `durationMs`.
- [ ] **Step 7:** Tests pass. Commit `feat: load MIDI files and play them as falling notes`.

**Hand test:** load a MIDI file, press play, watch and hear it.

### Task 4: Wait mode

**Files:** Create `src/song/steps.ts`, `src/practice/wait_engine.ts`. Modify `transport.ts`, `practice_canvas.ts`, `practice_screen.ts`. Tests `tests/song/steps.test.ts`, `tests/practice/wait_engine.test.ts`, extend `transport.test.ts`.

**Produces:**

```ts
export function buildSteps(notes: SongNote[], hands: PracticeHands, windowMs?: number): Step[]; // default 40
export type PressResult = 'correct' | 'wrong' | 'step_done';
export class WaitEngine {
  constructor(steps: Step[]);
  current(): Step | null;                 // null when the song is finished
  duePitches(): number[];                 // pitches of the current step not yet freshly pressed
  noteOn(pitch: number): PressResult;
  noteOff(pitch: number): void;
  seekToTime(timeMs: number): void;       // current becomes the first step at or after timeMs
}
// Transport gains
waitEnabled: boolean;                      // default true
attach(engine: WaitEngine): void;
```

- [ ] **Step 1:** Failing tests for `buildSteps`. Notes at 0, 20 and 39 ms form one step with `timeMs` 0. A note at 41 ms starts a new step. With `hands` set to `'right'`, left-hand notes are left out. Duplicate pitches inside a step appear once.
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Failing tests for `WaitEngine`. Single note. Right pitch returns `step_done`. Wrong pitch returns `wrong` and changes nothing. Chord E4 and G4. E4 then G4 with both held returns `correct` then `step_done`. E4 pressed, released, then G4 does not finish the step until E4 is down again. Two steps of the same pitch. Holding the key through does not finish the second step; release and press does (Review Focus 4). Keys held from before the step became current do not count.
- [ ] **Step 4:** Implement. A step is done when every pitch has had a note on since the step became current and all are down together.
- [ ] **Step 5:** Failing tests for `Transport` with an engine. With wait on, `tick` never moves past the current step's `timeMs`. When the engine reports the step done before the bar arrives, the transport glides at four times speed up to that step's time, sounding any other-hand notes it crosses in order, then returns to normal speed. With wait off, it never stops.
- [ ] **Step 6:** Implement. `practice_screen` sends input events to the engine. Due keys glow in their hand colour with the note name. A wrong key flashes coral with a cross for 300 ms. The play line pulses while waiting.
- [ ] **Step 7:** Tests pass. Commit `feat: wait mode`.

**Hand test:** the song stops at each note and moves on only when the right keys are down.

### Task 5: Hands and the other hand through the piano

**Files:** Create `src/output/midi_output.ts`, `src/song/hand_split.ts`. Modify `transport.ts`, `practice_screen.ts`. Tests `tests/song/hand_split.test.ts`, extend `transport.test.ts`.

**Produces:**

```ts
export function swapHands(song: Song): Song;
export class MidiOutput implements NoteOutput { constructor(access: MIDIAccess); }
// Transport gains
practiceHands: PracticeHands;              // default 'both'
otherHandMuted: boolean;                   // default false
```

- [ ] **Step 1:** Failing tests. `swapHands` flips every note's hand and keeps ids. With `practiceHands` set to `'right'`, `onAutoNote` fires for left-hand notes only. With `'both'`, it never fires while wait is on. With `otherHandMuted`, it never fires.
- [ ] **Step 2:** Implement. Changing `practiceHands` rebuilds the steps and the engine, and seeks the engine to the current position.
- [ ] **Step 3:** `MidiOutput` sends note on and note off on channel 1 to every output. The screen uses `MidiOutput` when the status is `connected`, the synth otherwise. Pressed keys sound through the synth only when no piano is connected. `allOff` runs on pause, seek and leaving the screen.
- [ ] **Step 4:** Controls for Right, Left, Both, a mute toggle, a wait toggle and "Swap hands", styled as in the mockup.
- [ ] **Step 5:** Tests pass. Commit `feat: hand selection and other-hand playback`.

**Hand test:** choose Right. The piano plays the left hand by itself and waits for your right hand.

### Task 6: Tempo and loop

**Files:** Modify `transport.ts`, `practice_canvas.ts`, `practice_screen.ts`. Extend `transport.test.ts`.

**Produces:**

```ts
setTempo(percent: number): void;           // clamps to 25..100, rounds to the nearest 5
setLoop(startMs: number, endMs: number): boolean;  // snaps both to step times; false if refused
clearLoop(): void;
loop: { startMs: number; endMs: number } | null;
```

- [ ] **Step 1:** Failing tests. `setTempo(23)` gives 0.25, `setTempo(62)` gives 0.60, `setTempo(140)` gives 1. A loop from 1000 to 3000 snaps to the nearest step times. Crossing `endMs` seeks to `startMs` and re-seeks the engine. A loop with the end before the start, or with no step inside, returns false and leaves `loop` unchanged (Review Focus 5).
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Tempo minus and plus buttons with the percentage between. Loop button cycles "set start", "set end", "clear". The progress strip shows position and the loop band, and a tap on it seeks.
- [ ] **Step 4:** Tests pass. Commit `feat: tempo control and section loop`.

### Task 7: Song list saved on the device

**Files:** Create `src/storage/song_store.ts`. Modify `song_list_screen.ts`. Test `tests/storage/song_store.test.ts` with `fake-indexeddb` (dev dependency, Apache-2.0).

**Produces:**

```ts
export interface SongSummary { id: string; title: string; durationMs: number; addedAt: number; }
export interface SongSettings { tempoPercent: number; practiceHands: PracticeHands; loop: { startMs: number; endMs: number } | null; }
export class SongStore {
  save(song: Song): Promise<void>;
  list(): Promise<SongSummary[]>;          // newest first
  load(id: string): Promise<Song | null>;
  remove(id: string): Promise<void>;
  saveSettings(id: string, settings: SongSettings): Promise<void>;
  loadSettings(id: string): Promise<SongSettings | null>;
}
```

- [ ] **Step 1:** Failing tests for save then list, load of a missing id returning null, remove, and settings round trip.
- [ ] **Step 2:** Implement. The stored thing is the parsed `Song`, so hand fixes are kept.
- [ ] **Step 3:** The list shows saved songs with a delete button that asks first. Opening a song restores its tempo, hands and loop.
- [ ] **Step 4:** Tests pass. Commit `feat: song library stored on the device`.

### Task 8: Night Stage finish, install, offline, stay awake

**Files:** Modify `theme.ts`, `practice_canvas.ts`, both screens, `vite.config.ts`, `index.html`. Create `public/icons/*`, web manifest through `vite-plugin-pwa`.

- [ ] **Step 1:** Match the mockup at 915 x 412 and at 1180 x 820. The song title must not be cut off; shorten with an ellipsis only past 28 characters and give it the free width. Compare screenshots with the mockup side by side.
- [ ] **Step 2:** Manifest with name "Piano Practice", `display: fullscreen`, `orientation: landscape`, dark theme colour, 192 and 512 px icons. Service worker precaches the build.
- [ ] **Step 3:** Request a screen wake lock on entering the practice screen. Release it on leaving. Ask again when the page becomes visible.
- [ ] **Step 4:** In portrait, show "Turn your phone sideways" over the screen.
- [ ] **Step 5:** Offer the `visual-reviewer` pass to Varun before calling the look final. Commit `feat: Night Stage look, installable and offline`.

**Hand test:** install from Chrome's menu on the phone, turn on flight mode, open it and practise.

### Task 9: One-track MIDI, split and tap to fix

**Files:** Modify `hand_split.ts`, `midi_loader.ts`, `practice_canvas.ts`, `practice_screen.ts`. Extend `hand_split.test.ts`.

**Produces:**

```ts
export function splitByPitch(song: Song, splitPitch?: number): Song;   // default 60; pitch >= split is right
export function moveNote(song: Song, noteId: number): Song;            // flips one note's hand
// practice_canvas.ts
noteAt(x: number, y: number): number | null;                           // note id under a tap
```

- [ ] **Step 1:** Failing tests. Pitch 59 goes left, 60 goes right. `moveNote` flips one note and leaves the rest. An unknown id returns the song unchanged.
- [ ] **Step 2:** Implement. `loadMidi` with `leftTrack` null now applies `splitByPitch`.
- [ ] **Step 3:** An "Edit hands" toggle pauses the song. In that mode a tap on a bar flips its hand, rebuilds the steps and saves the song.
- [ ] **Step 4:** Tests pass. Commit `feat: pitch-based hand split with tap to fix`.

### Task 10: MusicXML files

**Files:** Create `src/song/musicxml_loader.ts`. Modify `song_list_screen.ts`. Test `tests/song/musicxml_loader.test.ts` with small XML strings in the test file.

**Produces:**

```ts
export function loadMusicXml(xml: string, title: string): Song;        // throws SongLoadError
export function unzipMxl(bytes: ArrayBuffer): string;                  // the root score file inside a .mxl
```

- [ ] **Step 1:** Failing tests. Staff 1 notes are right hand and staff 2 are left. With no staff numbers and two parts, the first part is right. A tempo of 120 puts the second crotchet at 500 ms. A chord (`<chord/>`) shares its start time. Tied notes join into one note. Rests, `<backup>` and `<forward>` move time correctly. Grace notes are skipped. Non-XML input throws `SongLoadError`.
- [ ] **Step 2:** Implement with `DOMParser` for `score-partwise` files. Repeats are played once. `unzipMxl` uses `fflate` and reads `META-INF/container.xml` to find the score.
- [ ] **Step 3:** The file picker accepts `.musicxml`, `.xml` and `.mxl`.
- [ ] **Step 4:** Tests pass. Commit `feat: MusicXML import`.

---

## After this plan

Separate later projects, each with its own short design: video to MIDI script, PDF to MusicXML, iPad.
