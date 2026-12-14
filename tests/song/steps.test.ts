import { describe, expect, it } from 'vitest';
import { buildSteps } from '../../src/song/steps';
import { makeSong } from '../../src/song/song_model';

const note = (pitch: number, startMs: number, hand: 'right' | 'left' = 'right') =>
  ({ pitch, startMs, durationMs: 200, velocity: 80, hand });

describe('buildSteps', () => {
  it('groups notes that start within 40 ms', () => {
    const song = makeSong('S', [note(60, 0), note(64, 20), note(67, 39), note(72, 41)]);
    const steps = buildSteps(song.notes, 'both');
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ index: 0, timeMs: 0, pitches: [60, 64, 67] });
    expect(steps[1]).toMatchObject({ index: 1, timeMs: 41, pitches: [72] });
  });
  it('leaves out the hand that is not practised', () => {
    const song = makeSong('S', [note(48, 0, 'left'), note(60, 0), note(50, 500, 'left')]);
    expect(buildSteps(song.notes, 'right').map((step) => step.pitches)).toEqual([[60]]);
    expect(buildSteps(song.notes, 'left').map((step) => step.pitches)).toEqual([[48], [50]]);
    expect(buildSteps(song.notes, 'both').map((step) => step.pitches)).toEqual([[48, 60], [50]]);
  });
  it('lists a duplicated pitch once and keeps both note ids', () => {
    const song = makeSong('S', [note(60, 0, 'left'), note(60, 0, 'right')]);
    const steps = buildSteps(song.notes, 'both');
    expect(steps[0].pitches).toEqual([60]);
    expect(steps[0].noteIds).toHaveLength(2);
  });
  it('honours a custom window', () => {
    const song = makeSong('S', [note(60, 0), note(64, 60)]);
    expect(buildSteps(song.notes, 'both', 100)).toHaveLength(1);
  });
});
