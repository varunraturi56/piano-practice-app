import type { Step } from '../song/song_model';

export type PressResult = 'correct' | 'wrong' | 'step_done';

/**
 * Decides whether the current step has been played.
 * A step is done when every pitch in it has been pressed since it became current, and all are down together.
 */
export class WaitEngine {
  private index = 0;
  private fresh = new Set<number>();
  private held = new Set<number>();

  constructor(private readonly steps: Step[]) {}

  current(): Step | null {
    return this.steps[this.index] ?? null;
  }

  /** Pitches of the current step still to be pressed (or pressed and let go again). */
  duePitches(): number[] {
    const step = this.current();
    if (!step) return [];
    return step.pitches.filter((pitch) => !(this.fresh.has(pitch) && this.held.has(pitch)));
  }

  noteOn(pitch: number): PressResult {
    this.held.add(pitch);
    const step = this.current();
    if (!step) return 'correct';
    if (!step.pitches.includes(pitch)) return 'wrong';
    this.fresh.add(pitch);
    if (this.duePitches().length > 0) return 'correct';
    this.index += 1;
    this.fresh.clear();
    return 'step_done';
  }

  noteOff(pitch: number): void {
    this.held.delete(pitch);
  }

  /** The current step becomes the first one at or after the given time. */
  seekToTime(timeMs: number): void {
    const found = this.steps.findIndex((step) => step.timeMs >= timeMs);
    this.index = found === -1 ? this.steps.length : found;
    this.fresh.clear();
  }
}
