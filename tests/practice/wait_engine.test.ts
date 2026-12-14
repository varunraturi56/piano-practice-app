import { describe, expect, it } from 'vitest';
import { WaitEngine } from '../../src/practice/wait_engine';
import type { Step } from '../../src/song/song_model';

const step = (index: number, timeMs: number, pitches: number[]): Step => ({ index, timeMs, pitches, noteIds: [] });

describe('WaitEngine', () => {
  it('finishes a single-note step on the right pitch', () => {
    const engine = new WaitEngine([step(0, 0, [60]), step(1, 500, [62])]);
    expect(engine.noteOn(60)).toBe('step_done');
    expect(engine.current()!.index).toBe(1);
  });
  it('reports a wrong pitch and changes nothing', () => {
    const engine = new WaitEngine([step(0, 0, [60])]);
    expect(engine.noteOn(61)).toBe('wrong');
    expect(engine.current()!.index).toBe(0);
    expect(engine.duePitches()).toEqual([60]);
  });
  it('accepts a chord in any order once all keys are down', () => {
    const engine = new WaitEngine([step(0, 0, [64, 67])]);
    expect(engine.noteOn(67)).toBe('correct');
    expect(engine.duePitches()).toEqual([64]);
    expect(engine.noteOn(64)).toBe('step_done');
    expect(engine.current()).toBeNull();
  });
  it('needs all chord keys down at the same moment', () => {
    const engine = new WaitEngine([step(0, 0, [64, 67])]);
    engine.noteOn(64);
    engine.noteOff(64);
    expect(engine.noteOn(67)).toBe('correct');
    expect(engine.current()!.index).toBe(0);
    expect(engine.duePitches()).toEqual([64]);
    expect(engine.noteOn(64)).toBe('step_done');
  });
  it('needs a fresh press when the same pitch repeats', () => {
    const engine = new WaitEngine([step(0, 0, [60]), step(1, 500, [60]), step(2, 900, [62])]);
    expect(engine.noteOn(60)).toBe('step_done');
    expect(engine.current()!.index).toBe(1);
    expect(engine.duePitches()).toEqual([60]);
    engine.noteOff(60);
    expect(engine.noteOn(60)).toBe('step_done');
    expect(engine.current()!.index).toBe(2);
  });
  it('does not count keys held from before the step', () => {
    const engine = new WaitEngine([step(0, 0, [60]), step(1, 500, [62, 64])]);
    engine.noteOn(62);
    engine.noteOn(60);
    expect(engine.current()!.index).toBe(1);
    expect(engine.noteOn(64)).toBe('correct');
    expect(engine.current()!.index).toBe(1);
    engine.noteOff(62);
    expect(engine.noteOn(62)).toBe('step_done');
  });
  it('seeks to the first step at or after a time', () => {
    const engine = new WaitEngine([step(0, 0, [60]), step(1, 500, [62]), step(2, 900, [64])]);
    engine.seekToTime(500);
    expect(engine.current()!.index).toBe(1);
    engine.seekToTime(501);
    expect(engine.current()!.index).toBe(2);
    engine.seekToTime(5000);
    expect(engine.current()).toBeNull();
  });
  it('treats any press as harmless once the song is finished', () => {
    const engine = new WaitEngine([]);
    expect(engine.noteOn(60)).toBe('correct');
  });
});
