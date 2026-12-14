import { describe, expect, it } from 'vitest';
import { moveNote, splitByPitch, swapHands } from '../../src/song/hand_split';
import { makeSong } from '../../src/song/song_model';

const song = makeSong('Split', [
  { pitch: 59, startMs: 0, durationMs: 100, velocity: 80, hand: 'right' },
  { pitch: 60, startMs: 0, durationMs: 100, velocity: 80, hand: 'right' },
  { pitch: 72, startMs: 500, durationMs: 100, velocity: 80, hand: 'left' },
]);

describe('hand split', () => {
  it('splits at middle C', () => {
    expect(splitByPitch(song).notes.map((note) => note.hand)).toEqual(['left', 'right', 'right']);
  });
  it('splits at a chosen pitch', () => {
    expect(splitByPitch(song, 72).notes.map((note) => note.hand)).toEqual(['left', 'left', 'right']);
  });
  it('swaps every hand and keeps ids', () => {
    const swapped = swapHands(song);
    expect(swapped.notes.map((note) => note.hand)).toEqual(['left', 'left', 'right']);
    expect(swapped.notes.map((note) => note.id)).toEqual([0, 1, 2]);
    expect(song.notes[0].hand).toBe('right');
  });
  it('moves one note to the other hand', () => {
    expect(moveNote(song, 1).notes.map((note) => note.hand)).toEqual(['right', 'left', 'left']);
  });
  it('returns the song unchanged for an unknown id', () => {
    expect(moveNote(song, 99)).toBe(song);
  });
});
