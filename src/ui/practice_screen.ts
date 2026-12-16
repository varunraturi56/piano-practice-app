import { InputHub, type NoteEvent } from '../input/note_input';
import { KeyInput } from '../input/key_input';
import { MidiInput, type MidiStatus } from '../input/midi_input';
import { MidiOutput } from '../output/midi_output';
import type { NoteOutput } from '../output/note_output';
import { SampledOutput, SOUNDS } from '../output/sampled_output';
import { pedalChangeTimes, ringEndMs } from '../practice/pedal';
import { Transport } from '../practice/transport';
import { keyboardRange } from '../render/keyboard_layout';
import { PracticeCanvas } from '../render/practice_canvas';
import { theme } from '../render/theme';
import { visibleMsFor, ZOOM_LEVELS, zoomLevelById } from '../render/zoom';
import { moveNote, swapHands } from '../song/hand_split';
import type { Hand, PracticeHands, Song, SongNote } from '../song/song_model';
import type { SongStore } from '../storage/song_store';
import { setMasterVolume, VOLUME_LEVELS, volumeLevelById } from '../output/master_volume';

const MAX_FRAME_MS = 100;
const TEMPO_STEP = 5;
const PRESSED_VELOCITY = 90;
/** With ring on, a note still sounding this long after it began is let go, in case the song is paused or waiting. */
const RING_SAFETY_MS = 6000;
/** A key the app plays stays lit for at least this long, so very short notes can be seen. */
const MIN_LIT_MS = 140;
const SOUND_SETTING_KEY = 'piano-practice-sound';
const VOLUME_SETTING_KEY = 'piano-practice-volume';
const ZOOM_SETTING_KEY = 'piano-practice-zoom';

const TEMPLATE = `
  <header class="top-bar">
    <button class="icon-button" data-role="back" aria-label="Back to songs">&#8592;</button>
    <div class="title">
      <h1 data-role="title"></h1>
      <div class="status" data-role="status">Looking for a piano</div>
    </div>
    <div class="group" role="group" aria-label="Hand to practise">
      <button data-hand="right"><i class="dot rh"></i>Right</button>
      <button data-hand="left"><i class="dot lh"></i>Left</button>
      <button data-hand="both">Both</button>
    </div>
    <div class="group tempo" role="group" aria-label="Tempo">
      <button data-role="slower" aria-label="Slower">&#8722;</button>
      <output data-role="tempo">100%</output>
      <button data-role="faster" aria-label="Faster">+</button>
    </div>
    <button class="loop-button accent" data-role="loop" aria-pressed="false">Loop</button>
    <button class="icon-button" data-role="more" aria-label="More options" aria-expanded="false">&#8943;</button>
    <button class="play-button primary" data-role="play" aria-label="Play">&#9654;</button>
  </header>
  <div class="progress" data-role="progress" aria-label="Song position">
    <div class="progress-track">
      <div class="progress-fill" data-role="fill"></div>
      <div class="progress-loop" data-role="loop-band" hidden></div>
      <div class="progress-mark" data-role="loop-mark" hidden></div>
    </div>
  </div>
  <div class="stage">
    <canvas></canvas>
    <div class="hint" data-role="hint"></div>
    <div class="menu" data-role="menu" hidden>
      <button data-role="wait" aria-pressed="true">Wait for me <span>On</span></button>
      <button data-role="mute" aria-pressed="false">Mute the other hand <span>Off</span></button>
      <button data-role="ring" aria-pressed="true">Let notes ring <span>On</span></button>
      <label class="menu-select">Sound
        <select data-role="sound" aria-label="Sound"></select>
      </label>
      <label class="menu-select">Volume
        <select data-role="volume" aria-label="Volume"></select>
      </label>
      <label class="menu-select">Zoom
        <select data-role="zoom" aria-label="Zoom"></select>
      </label>
      <button data-role="edit" aria-pressed="false">Edit hands <span>Off</span></button>
      <button data-role="swap">Swap hands <span>&#8644;</span></button>
    </div>
  </div>
  <div class="turn-notice">Turn your phone sideways</div>
`;

function statusText(status: MidiStatus, deviceName: string | null): string {
  if (status === 'connected') return `${deviceName ?? 'Piano'} connected`;
  if (status === 'denied') return 'MIDI blocked. Tap to retry';
  if (status === 'unsupported') return 'No MIDI here. Tap the keys';
  return 'No piano. Tap the keys';
}

/** Shows the practice screen for one song. Returns a function that closes it and frees everything. */
export function openPracticeScreen(root: HTMLElement, initialSong: Song, store: SongStore, onBack: () => void): () => void {
  let song = initialSong;
  const screen = document.createElement('div');
  screen.className = 'practice';
  screen.innerHTML = TEMPLATE;
  root.replaceChildren(screen);

  const find = <T extends HTMLElement>(role: string): T => screen.querySelector<T>(`[data-role="${role}"]`)!;
  const titleElement = find('title');
  const statusElement = find('status');
  const tempoElement = find<HTMLOutputElement>('tempo');
  const playButton = find<HTMLButtonElement>('play');
  const loopButton = find<HTMLButtonElement>('loop');
  const moreButton = find<HTMLButtonElement>('more');
  const menu = find('menu');
  const hint = find('hint');
  const progress = find('progress');
  const fill = find('fill');
  const loopBand = find('loop-band');
  const loopMark = find('loop-mark');
  const handButtons = Array.from(screen.querySelectorAll<HTMLButtonElement>('[data-hand]'));

  titleElement.textContent = song.title;
  titleElement.title = song.title;

  const transport = new Transport(song);
  const canvas = new PracticeCanvas(screen.querySelector('canvas')!);
  const synth = new SampledOutput(import.meta.env.BASE_URL);
  const volumeSelect = find<HTMLSelectElement>('volume');
  for (const level of VOLUME_LEVELS) volumeSelect.add(new Option(level.label, level.id));
  let savedVolume: string | null = null;
  try {
    savedVolume = window.localStorage.getItem(VOLUME_SETTING_KEY);
  } catch {
    // Private mode. Volume starts at the default.
  }
  volumeSelect.value = volumeLevelById(savedVolume).id;
  setMasterVolume(volumeLevelById(savedVolume));
  volumeSelect.addEventListener('change', () => {
    setMasterVolume(volumeLevelById(volumeSelect.value));
    try {
      window.localStorage.setItem(VOLUME_SETTING_KEY, volumeSelect.value);
    } catch {
      // Private mode. The choice lasts until the page closes.
    }
  });

  const soundSelect = find<HTMLSelectElement>('sound');
  for (const sound of SOUNDS) soundSelect.add(new Option(sound.label, sound.id));
  const readSavedSound = (): string | null => {
    try {
      return window.localStorage.getItem(SOUND_SETTING_KEY);
    } catch {
      return null;
    }
  };
  const showSoundName = (): void => {
    soundSelect.value = synth.current.id;
    for (const option of Array.from(soundSelect.options)) {
      const sound = SOUNDS.find((candidate) => candidate.id === option.value)!;
      option.textContent = synth.isLoading && sound.id === synth.current.id ? `${sound.label} (loading)` : sound.label;
    }
  };
  synth.onLoadChange = showSoundName;
  synth.setSound(readSavedSound() ?? SOUNDS[0].id);
  showSoundName();
  const midiInput = new MidiInput();
  const hub = new InputHub();
  let midiOutput: MidiOutput | null = null;
  let midiStatus: MidiStatus = 'not_connected';

  const held = new Set<number>();
  const wrong = new Map<number, number>();
  const autoTimers = new Map<number, number>();
  /** Keys the app is playing right now, with the hand, so they can be lit. */
  const autoLit = new Map<number, Hand>();
  const litTimers = new Map<number, number>();
  let ringEnabled = true;
  let zoomLevel = ZOOM_LEVELS[0];
  try {
    zoomLevel = zoomLevelById(window.localStorage.getItem(ZOOM_SETTING_KEY));
  } catch {
    // Private mode. Zoom starts at normal.
  }
  const zoomSelect = find<HTMLSelectElement>('zoom');
  for (const level of ZOOM_LEVELS) zoomSelect.add(new Option(level.label, level.id));
  zoomSelect.value = zoomLevel.id;
  /** Song times where the pedal would change, and the song time each ringing key is let go. */
  let pedalChanges: number[] = [];
  const ringEnds = new Map<number, number>();
  let noteHands = new Map<number, Hand>();
  let tempoPercent = 100;
  let editMode = false;
  let pendingLoopStartMs: number | null = null;
  let hintTimer = 0;
  let closed = false;
  let frame = 0;
  let lastFrameTime = 0;
  let wakeLock: WakeLockSentinel | null = null;

  const autoOutput = (): NoteOutput => (midiStatus === 'connected' && midiOutput?.hasDevice ? midiOutput : synth);

  function silence(): void {
    for (const timer of autoTimers.values()) window.clearTimeout(timer);
    autoTimers.clear();
    ringEnds.clear();
    for (const timer of litTimers.values()) window.clearTimeout(timer);
    litTimers.clear();
    autoLit.clear();
    synth.allOff();
    midiOutput?.allOff();
  }

  function applySong(next: Song, save: boolean): void {
    song = next;
    noteHands = new Map(song.notes.map((note) => [note.id, note.hand]));
    transport.setSong(song);
    pedalChanges = pedalChangeTimes(song.notes);
    if (save) void store.save(song).catch(() => showHint('Could not save the change'));
  }

  /** The keyboard always shows every key the song uses. Zoom only makes the bars taller. */
  function setRange(): void {
    canvas.setVisibleMs(visibleMsFor(zoomLevel));
    const pitches = song.notes.map((note) => note.pitch);
    const range = keyboardRange(Math.min(...pitches), Math.max(...pitches));
    canvas.setRange(range.low, range.high);
  }

  function showHint(text: string, forMs = 2200): void {
    hint.textContent = text;
    window.clearTimeout(hintTimer);
    if (forMs > 0) hintTimer = window.setTimeout(() => { hint.textContent = ''; }, forMs);
  }

  function saveSettings(): void {
    void store
      .saveSettings(song.id, { tempoPercent, practiceHands: transport.practiceHands, loop: transport.loop })
      .catch(() => {});
  }

  function setToggle(button: HTMLButtonElement, on: boolean): void {
    button.setAttribute('aria-pressed', String(on));
    const label = button.querySelector('span');
    if (label) label.textContent = on ? 'On' : 'Off';
  }

  function refreshControls(): void {
    for (const button of handButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.hand === transport.practiceHands));
    }
    tempoElement.textContent = `${tempoPercent}%`;
    playButton.innerHTML = transport.playing ? '&#10073;&#10073;' : '&#9654;';
    playButton.setAttribute('aria-label', transport.playing ? 'Pause' : 'Play');
    loopButton.setAttribute('aria-pressed', String(transport.loop !== null));
    loopButton.textContent = pendingLoopStartMs !== null ? 'Set end' : transport.loop ? 'Loop on' : 'Loop';
    setToggle(find<HTMLButtonElement>('wait'), transport.waitEnabled);
    setToggle(find<HTMLButtonElement>('mute'), transport.otherHandMuted);
    setToggle(find<HTMLButtonElement>('ring'), ringEnabled);
    setToggle(find<HTMLButtonElement>('edit'), editMode);
  }

  function setPlaying(playing: boolean): void {
    if (playing && editMode) setEditMode(false);
    if (playing && transport.positionMs >= transport.durationMs) {
      transport.seek(transport.loop?.startMs ?? 0);
    }
    transport.playing = playing;
    if (!playing) silence();
    refreshControls();
  }

  function setEditMode(on: boolean): void {
    editMode = on;
    if (on) {
      transport.playing = false;
      silence();
      showHint('Tap a note to move it to the other hand', 0);
    } else {
      hint.textContent = '';
    }
    refreshControls();
  }

  function flashWrong(pitch: number): void {
    window.clearTimeout(wrong.get(pitch));
    wrong.set(pitch, window.setTimeout(() => wrong.delete(pitch), theme.wrongFlashMs));
  }

  function handleNote(event: NoteEvent): void {
    const pianoSoundsItself = midiStatus === 'connected';
    if (event.type === 'off') {
      held.delete(event.pitch);
      transport.noteOff(event.pitch);
      if (!pianoSoundsItself) synth.noteOff(event.pitch);
      return;
    }
    held.add(event.pitch);
    if (!pianoSoundsItself) synth.noteOn(event.pitch, PRESSED_VELOCITY);
    if (editMode || !transport.waitEnabled) return;
    const step = transport.engine.current();
    const stepIsAtLine = step !== null && step.timeMs <= transport.positionMs + 1;
    if (!transport.playing) {
      // Pressing a key the song is waiting for starts it, so the phone need not be touched.
      if (!stepIsAtLine || !step.pitches.includes(event.pitch)) return;
      setPlaying(true);
    }
    if (transport.noteOn(event.pitch) === 'wrong') flashWrong(event.pitch);
  }

  transport.onAutoNote = (note: SongNote): void => {
    const output = autoOutput();
    const writtenMs = note.durationMs / transport.tempo;
    if (autoTimers.has(note.pitch)) {
      // The same key again while it still rings: release it first, as a real key would.
      window.clearTimeout(autoTimers.get(note.pitch));
      output.noteOff(note.pitch);
    }
    output.noteOn(note.pitch, note.velocity);
    // With ring on, the key is let go when the song reaches the next pedal change (see releaseRungNotes).
    // The timer is then only a safety net.
    if (ringEnabled) ringEnds.set(note.pitch, ringEndMs(note, pedalChanges));
    else ringEnds.delete(note.pitch);
    autoTimers.set(
      note.pitch,
      window.setTimeout(() => {
        autoTimers.delete(note.pitch);
        ringEnds.delete(note.pitch);
        output.noteOff(note.pitch);
      }, ringEnabled ? Math.max(writtenMs, RING_SAFETY_MS) : writtenMs),
    );
    window.clearTimeout(litTimers.get(note.pitch));
    autoLit.set(note.pitch, note.hand);
    litTimers.set(
      note.pitch,
      window.setTimeout(() => {
        litTimers.delete(note.pitch);
        autoLit.delete(note.pitch);
      }, Math.max(writtenMs, MIN_LIT_MS)),
    );
  };
  /** Lets go of ringing keys whose pedal change the song has now reached. */
  function releaseRungNotes(): void {
    if (ringEnds.size === 0) return;
    const output = autoOutput();
    for (const [pitch, endMs] of ringEnds) {
      if (transport.positionMs < endMs) continue;
      ringEnds.delete(pitch);
      window.clearTimeout(autoTimers.get(pitch));
      autoTimers.delete(pitch);
      output.noteOff(pitch);
    }
  }
  transport.onEnd = () => refreshControls();
  transport.onJump = () => silence();

  midiInput.onStatus((status, deviceName) => {
    midiStatus = status;
    if (midiInput.access && !midiOutput) midiOutput = new MidiOutput(midiInput.access);
    statusElement.textContent = statusText(status, deviceName);
    statusElement.dataset.state = status;
  });
  statusElement.addEventListener('click', () => {
    if (midiStatus !== 'connected') midiInput.start(handleNote);
  });

  canvas.onNoteTap = (noteId) => applySong(moveNote(song, noteId), true);

  hub.add(midiInput);
  hub.add(new KeyInput());
  hub.add(canvas);

  // Controls
  find('back').addEventListener('click', onBack);
  playButton.addEventListener('click', () => setPlaying(!transport.playing));
  for (const button of handButtons) {
    button.addEventListener('click', () => {
      transport.setPracticeHands(button.dataset.hand as PracticeHands);
      silence();
      refreshControls();
      saveSettings();
    });
  }
  const changeTempo = (delta: number): void => {
    transport.setTempo(tempoPercent + delta);
    tempoPercent = Math.round(transport.tempo * 100);
    refreshControls();
    saveSettings();
  };
  find('slower').addEventListener('click', () => changeTempo(-TEMPO_STEP));
  find('faster').addEventListener('click', () => changeTempo(TEMPO_STEP));

  loopButton.addEventListener('click', () => {
    if (transport.loop) {
      transport.clearLoop();
      showHint('Loop cleared');
    } else if (pendingLoopStartMs === null) {
      pendingLoopStartMs = transport.positionMs;
      showHint('Loop starts here. Play on, then tap again to set the end', 3500);
    } else {
      const accepted = transport.setLoop(pendingLoopStartMs, transport.positionMs);
      pendingLoopStartMs = null;
      showHint(accepted ? 'Loop set' : 'That loop is too short. Move further on and try again');
    }
    refreshControls();
    saveSettings();
  });

  const closeMenu = (): void => {
    menu.hidden = true;
    moreButton.setAttribute('aria-expanded', 'false');
  };
  moreButton.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    moreButton.setAttribute('aria-expanded', String(!menu.hidden));
  });
  // A tap anywhere outside the menu closes it.
  const handleOutsideTap = (event: PointerEvent): void => {
    if (menu.hidden) return;
    const target = event.target as Node;
    if (!menu.contains(target) && !moreButton.contains(target)) closeMenu();
  };
  document.addEventListener('pointerdown', handleOutsideTap, true);
  find('wait').addEventListener('click', () => {
    transport.setWaitEnabled(!transport.waitEnabled);
    silence();
    refreshControls();
    closeMenu();
  });
  find('mute').addEventListener('click', () => {
    transport.otherHandMuted = !transport.otherHandMuted;
    silence();
    refreshControls();
    closeMenu();
  });
  soundSelect.addEventListener('change', () => {
    silence();
    synth.setSound(soundSelect.value);
    showSoundName();
    try {
      window.localStorage.setItem(SOUND_SETTING_KEY, soundSelect.value);
    } catch {
      // Private mode. The choice lasts until the page closes.
    }
  });
  zoomSelect.addEventListener('change', () => {
    zoomLevel = zoomLevelById(zoomSelect.value);
    try {
      window.localStorage.setItem(ZOOM_SETTING_KEY, zoomLevel.id);
    } catch {
      // Private mode. The choice lasts until the page closes.
    }
    setRange();
  });
  find('ring').addEventListener('click', () => {
    ringEnabled = !ringEnabled;
    silence();
    refreshControls();
    closeMenu();
  });
  find('edit').addEventListener('click', () => {
    setEditMode(!editMode);
    closeMenu();
  });
  find('swap').addEventListener('click', () => {
    applySong(swapHands(song), true);
    showHint('Hands swapped');
    closeMenu();
  });

  const seekFromPointer = (event: PointerEvent): void => {
    const track = progress.querySelector('.progress-track')!.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - track.left) / track.width));
    transport.seek(fraction * transport.durationMs);
  };
  progress.addEventListener('pointerdown', (event) => {
    progress.setPointerCapture(event.pointerId);
    seekFromPointer(event);
  });
  progress.addEventListener('pointermove', (event) => {
    if (progress.hasPointerCapture(event.pointerId)) seekFromPointer(event);
  });

  const handleKey = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      event.preventDefault();
      setPlaying(!transport.playing);
    }
  };
  window.addEventListener('keydown', handleKey);

  // Screen wake lock, so the phone stays on while practising.
  const requestWakeLock = async (): Promise<void> => {
    if (closed || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      wakeLock = null;
    }
  };
  const handleVisibility = (): void => {
    if (document.visibilityState === 'visible') {
      void requestWakeLock();
    } else {
      setPlaying(false);
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);
  void requestWakeLock();

  const handleResize = (): void => canvas.resize();
  window.addEventListener('resize', handleResize);

  function drawProgress(): void {
    const duration = transport.durationMs || 1;
    const percent = (value: number): string => `${(value / duration) * 100}%`;
    fill.style.width = percent(transport.positionMs);
    loopBand.hidden = transport.loop === null;
    if (transport.loop) {
      loopBand.style.left = percent(transport.loop.startMs);
      loopBand.style.width = percent(transport.loop.endMs - transport.loop.startMs);
    }
    loopMark.hidden = pendingLoopStartMs === null;
    if (pendingLoopStartMs !== null) loopMark.style.left = percent(pendingLoopStartMs);
  }

  function renderFrame(time: number): void {
    if (closed) return;
    const elapsed = lastFrameTime === 0 ? 0 : Math.min(MAX_FRAME_MS, time - lastFrameTime);
    lastFrameTime = time;
    const wasPlaying = transport.playing;
    transport.tick(elapsed);
    if (wasPlaying !== transport.playing) refreshControls();
    releaseRungNotes();

    const due = new Map<number, Hand>();
    const dueNoteIds = new Set<number>();
    const step = transport.engine.current();
    const stepIsAtLine = step !== null && step.timeMs <= transport.positionMs + 1;
    if (transport.waitEnabled && !editMode && stepIsAtLine) {
      const stillDue = new Set(transport.engine.duePitches());
      for (const noteId of step.noteIds) {
        dueNoteIds.add(noteId);
        const note = song.notes[noteId];
        if (note && stillDue.has(note.pitch) && !due.has(note.pitch)) due.set(note.pitch, noteHands.get(noteId) ?? 'right');
      }
    }
    canvas.render({
      song,
      positionMs: transport.positionMs,
      held,
      playing: autoLit,
      due,
      dueNoteIds,
      wrong: new Set(wrong.keys()),
      waiting: transport.waitEnabled && !editMode && stepIsAtLine,
      editMode,
      nowMs: time,
    });
    drawProgress();
    frame = window.requestAnimationFrame(renderFrame);
  }

  // Start
  applySong(song, false);
  setRange();
  canvas.resize();
  refreshControls();
  hub.start(handleNote);
  frame = window.requestAnimationFrame(renderFrame);

  void store.loadSettings(song.id).then((settings) => {
    if (!settings || closed) return;
    transport.setTempo(settings.tempoPercent);
    tempoPercent = Math.round(transport.tempo * 100);
    transport.setPracticeHands(settings.practiceHands);
    if (settings.loop) transport.setLoop(settings.loop.startMs, settings.loop.endMs);
    refreshControls();
  }).catch(() => {});

  return () => {
    closed = true;
    window.cancelAnimationFrame(frame);
    window.clearTimeout(hintTimer);
    for (const timer of wrong.values()) window.clearTimeout(timer);
    hub.stop();
    silence();
    window.removeEventListener('keydown', handleKey);
    document.removeEventListener('pointerdown', handleOutsideTap, true);
    window.removeEventListener('resize', handleResize);
    document.removeEventListener('visibilitychange', handleVisibility);
    void wakeLock?.release().catch(() => {});
  };
}
