import { describe, expect, it } from 'vitest';
import { MAX_RING_MS, pedalChangeTimes, ringEndMs } from '../../src/practice/pedal';
import type { Hand, SongNote } from '../../src/song/song_model';

let nextId = 0;
function note(pitch: number, startMs: number, durationMs: number, hand: Hand): SongNote {
  nextId += 1;
  return { id: nextId, pitch, startMs, durationMs, velocity: 80, hand };
}

describe('pedalChangeTimes', () => {
  it('changes on the lowest note of a left-hand pattern when the bass moves', () => {
    // F2 C3 E3 A3 E3 C3, then G2 D3 E3 B3 E3 D3, 150 ms apart.
    const pitches = [41, 48, 52, 57, 52, 48, 43, 50, 52, 59, 52, 50, 43];
    const notes = pitches.map((pitch, step) => note(pitch, step * 150, 120, 'left'));
    expect(pedalChangeTimes(notes)).toEqual([0, 900]);
  });
  it('keeps the pedal down when the same bass note repeats', () => {
    const pattern = [41, 48, 52, 57, 52, 48];
    const notes = [0, 1, 2].flatMap((round) => pattern.map((pitch, step) => note(pitch, (round * 6 + step) * 150, 120, 'left')));
    notes.push(note(41, 18 * 150, 120, 'left'));
    expect(pedalChangeTimes(notes)).toEqual([0]);
  });
  it('changes again on a repeated bass note after a long time', () => {
    const notes = [note(41, 0, 500, 'left'), note(41, 5000, 500, 'left')];
    expect(pedalChangeTimes(notes)).toEqual([0, 5000]);
  });
  it('changes once per bar on a slow bass line', () => {
    const notes = [note(57, 0, 1700, 'left'), note(59, 1800, 1700, 'left'), note(60, 3600, 1700, 'left')];
    expect(pedalChangeTimes(notes)).toEqual([0, 1800, 3600]);
  });
  it('ignores the right hand when there is a left hand', () => {
    const notes = [note(45, 0, 1000, 'left'), note(40, 200, 100, 'right'), note(47, 2000, 1000, 'left')];
    expect(pedalChangeTimes(notes)).toEqual([0, 2000]);
  });
  it('uses every note when the song has no left hand', () => {
    const notes = [note(60, 0, 300, 'right'), note(64, 300, 300, 'right'), note(55, 1500, 300, 'right')];
    expect(pedalChangeTimes(notes)).toEqual([0, 1500]);
  });
  it('gives one change for a chord', () => {
    const notes = [note(41, 0, 500, 'left'), note(41, 0, 500, 'left'), note(53, 0, 500, 'left')];
    expect(pedalChangeTimes(notes)).toEqual([0]);
  });
});

describe('ringEndMs', () => {
  const changes = [0, 1800, 3600];
  it('rings a short note until the next pedal change', () => {
    expect(ringEndMs(note(64, 600, 100, 'right'), changes)).toBe(1800);
  });
  it('lets a note that starts with the bass ring through that pedal', () => {
    expect(ringEndMs(note(69, 1800, 100, 'right'), changes)).toBe(3600);
  });
  it('treats a note just before a change as part of the new pedal', () => {
    expect(ringEndMs(note(69, 1700, 100, 'right'), changes)).toBe(3600);
  });
  it('never cuts a note shorter than it is written', () => {
    expect(ringEndMs(note(45, 0, 3000, 'left'), changes)).toBe(3000);
  });
  it('stops after the cap when no change comes', () => {
    expect(ringEndMs(note(64, 4000, 100, 'right'), changes)).toBe(4000 + MAX_RING_MS);
    expect(ringEndMs(note(64, 0, 100, 'right'), [])).toBe(MAX_RING_MS);
  });
});
