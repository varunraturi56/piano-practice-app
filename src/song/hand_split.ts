import type { Hand, Song } from './song_model';

export const MIDDLE_C = 60;

const otherHand = (hand: Hand): Hand => (hand === 'right' ? 'left' : 'right');

/** Guesses hands by pitch. Notes at or above the split pitch go to the right hand. */
export function splitByPitch(song: Song, splitPitch: number = MIDDLE_C): Song {
  return {
    ...song,
    notes: song.notes.map((note) => ({ ...note, hand: note.pitch >= splitPitch ? 'right' : 'left' })),
  };
}

/** Flips every note to the other hand. For files that have the tracks the other way round. */
export function swapHands(song: Song): Song {
  return { ...song, notes: song.notes.map((note) => ({ ...note, hand: otherHand(note.hand) })) };
}

/** Moves one note to the other hand. An unknown id returns the same song. */
export function moveNote(song: Song, noteId: number): Song {
  if (!song.notes.some((note) => note.id === noteId)) return song;
  return {
    ...song,
    notes: song.notes.map((note) => (note.id === noteId ? { ...note, hand: otherHand(note.hand) } : note)),
  };
}
