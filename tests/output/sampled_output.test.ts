import { describe, expect, it } from 'vitest';
import { nearestSample, playbackRate, SOUNDS, soundById } from '../../src/output/sampled_output';

describe('nearestSample', () => {
  it('returns a recorded pitch as it is', () => {
    expect(nearestSample(60)).toBe(60);
    expect(nearestSample(21)).toBe(21);
    expect(nearestSample(108)).toBe(108);
  });
  it('picks the closest recorded pitch for the keys in between', () => {
    expect(nearestSample(61)).toBe(60);
    expect(nearestSample(62)).toBe(63);
  });
  it('stays inside the recorded range', () => {
    expect(nearestSample(10)).toBe(21);
    expect(nearestSample(120)).toBe(108);
  });
});

describe('playbackRate', () => {
  it('is 1 for the recorded pitch and doubles each octave', () => {
    expect(playbackRate(60, 60)).toBe(1);
    expect(playbackRate(72, 60)).toBe(2);
    expect(playbackRate(61, 60)).toBeCloseTo(1.0595, 4);
  });
});

describe('soundById', () => {
  it('finds a sound and falls back to the first one', () => {
    expect(soundById('flute').label).toBe('Flute');
    expect(soundById('nothing')).toBe(SOUNDS[0]);
    expect(soundById(null)).toBe(SOUNDS[0]);
  });
  it('keeps the plain tone as a choice with no files', () => {
    expect(soundById('plain').folder).toBeNull();
  });
});
