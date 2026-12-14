import { buildSteps } from '../song/steps';
import type { PracticeHands, Song, SongNote, Step } from '../song/song_model';
import { WaitEngine, type PressResult } from './wait_engine';

const GLIDE_SPEED = 4;
const MIN_TEMPO_PERCENT = 25;
const MAX_TEMPO_PERCENT = 100;
const TEMPO_STEP_PERCENT = 5;

export interface LoopRange {
  startMs: number;
  endMs: number;
}

function nearest(values: number[], target: number): number {
  return values.reduce((best, value) => (Math.abs(value - target) < Math.abs(best - target) ? value : best));
}

/**
 * Owns the song position. Handles tempo, waiting at steps, gliding forward when a step is
 * played early, the loop, and telling the screen which notes the app should sound itself.
 */
export class Transport {
  positionMs = 0;
  tempo = 1;
  playing = false;
  waitEnabled = true;
  practiceHands: PracticeHands = 'both';
  otherHandMuted = false;
  loop: LoopRange | null = null;
  steps: Step[] = [];
  engine: WaitEngine = new WaitEngine([]);
  onAutoNote: (note: SongNote) => void = () => {};
  onEnd: () => void = () => {};
  onJump: () => void = () => {};

  private song: Song;
  private emitCursor = 0;
  private glideTargetMs: number | null = null;

  constructor(song: Song) {
    this.song = song;
    this.rebuild();
  }

  get durationMs(): number {
    return this.song.durationMs;
  }

  /** True while the song is held at a step that has not been played yet. */
  get isWaiting(): boolean {
    if (!this.playing || !this.waitEnabled) return false;
    const step = this.engine.current();
    return step !== null && this.positionMs >= step.timeMs;
  }

  setSong(song: Song): void {
    this.song = song;
    this.rebuild();
  }

  setPracticeHands(hands: PracticeHands): void {
    this.practiceHands = hands;
    this.rebuild();
  }

  setWaitEnabled(enabled: boolean): void {
    this.waitEnabled = enabled;
    this.glideTargetMs = null;
    this.engine.seekToTime(this.positionMs);
  }

  setTempo(percent: number): void {
    const rounded = Math.round(percent / TEMPO_STEP_PERCENT) * TEMPO_STEP_PERCENT;
    this.tempo = Math.min(MAX_TEMPO_PERCENT, Math.max(MIN_TEMPO_PERCENT, rounded)) / 100;
  }

  /** Sets a loop, snapped to step times. Returns false and changes nothing if the range holds no step. */
  setLoop(startMs: number, endMs: number): boolean {
    if (this.steps.length === 0) return false;
    const stepTimes = this.steps.map((step) => step.timeMs);
    const snappedStart = nearest(stepTimes, startMs);
    const snappedEnd = nearest([...stepTimes, this.durationMs], endMs);
    if (snappedEnd <= snappedStart) return false;
    this.loop = { startMs: snappedStart, endMs: snappedEnd };
    return true;
  }

  clearLoop(): void {
    this.loop = null;
  }

  seek(positionMs: number): void {
    this.positionMs = Math.min(this.durationMs, Math.max(0, positionMs));
    this.glideTargetMs = null;
    this.engine.seekToTime(this.positionMs);
    this.resetEmitCursor();
    this.onJump();
  }

  /** A key was pressed. Only judged in wait mode while playing. */
  noteOn(pitch: number): PressResult {
    const stepBefore = this.engine.current();
    const result = this.engine.noteOn(pitch);
    if (result === 'step_done' && stepBefore && stepBefore.timeMs > this.positionMs) {
      this.glideTargetMs = stepBefore.timeMs;
    }
    return result;
  }

  noteOff(pitch: number): void {
    this.engine.noteOff(pitch);
  }

  tick(elapsedMs: number): void {
    if (!this.playing) return;
    let target: number;
    if (this.glideTargetMs !== null) {
      target = Math.min(this.positionMs + elapsedMs * GLIDE_SPEED, this.glideTargetMs);
      if (target >= this.glideTargetMs) this.glideTargetMs = null;
    } else {
      target = this.positionMs + elapsedMs * this.tempo;
    }

    let blocked = false;
    if (this.waitEnabled) {
      const step = this.engine.current();
      if (step && target >= step.timeMs) {
        target = Math.max(this.positionMs, step.timeMs);
        blocked = true;
      }
    }
    this.positionMs = Math.min(target, this.durationMs);
    this.emitCrossedNotes(blocked);

    if (this.loop && this.positionMs >= this.loop.endMs) {
      this.seek(this.loop.startMs);
      return;
    }
    if (!blocked && this.positionMs >= this.durationMs) {
      this.playing = false;
      this.onEnd();
    }
  }

  private rebuild(): void {
    this.steps = buildSteps(this.song.notes, this.practiceHands);
    this.engine = new WaitEngine(this.steps);
    this.engine.seekToTime(this.positionMs);
    this.glideTargetMs = null;
    this.resetEmitCursor();
  }

  private resetEmitCursor(): void {
    const found = this.song.notes.findIndex((note) => note.startMs >= this.positionMs);
    this.emitCursor = found === -1 ? this.song.notes.length : found;
  }

  /** The app sounds the hand that is not practised. With both hands and wait off, it sounds everything. */
  private isAutoNote(note: SongNote): boolean {
    if (this.otherHandMuted) return false;
    if (this.practiceHands === 'both') return !this.waitEnabled;
    return note.hand !== this.practiceHands;
  }

  /** While held at a step, notes exactly at the step time wait too. */
  private emitCrossedNotes(blocked: boolean): void {
    const notes = this.song.notes;
    while (this.emitCursor < notes.length) {
      const note = notes[this.emitCursor];
      const crossed = blocked ? note.startMs < this.positionMs : note.startMs <= this.positionMs;
      if (!crossed) break;
      if (this.isAutoNote(note)) this.onAutoNote(note);
      this.emitCursor += 1;
    }
  }
}
