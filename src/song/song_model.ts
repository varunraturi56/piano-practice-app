export type Hand = 'right' | 'left';
export type PracticeHands = 'right' | 'left' | 'both';

/** One note. Times are milliseconds at 100% tempo, with the file's own tempo changes already applied. */
export interface SongNote {
  id: number;
  pitch: number;
  startMs: number;
  durationMs: number;
  velocity: number;
  hand: Hand;
}

/** A song from any source. Notes are sorted by startMs. */
export interface Song {
  id: string;
  title: string;
  durationMs: number;
  notes: SongNote[];
}

/** Notes of the practised hand or hands that start together. A single note or a chord. */
export interface Step {
  index: number;
  timeMs: number;
  pitches: number[];
  noteIds: number[];
}

export class SongLoadError extends Error {}

const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function pitchClassName(pitch: number): string {
  return NOTE_NAMES[((pitch % 12) + 12) % 12];
}

export function pitchName(pitch: number): string {
  return `${pitchClassName(pitch)}${Math.floor(pitch / 12) - 1}`;
}

export function newSongId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `song-${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}

/** Sorts notes by time then pitch, renumbers ids, and works out the length. */
export function makeSong(title: string, notes: Array<Omit<SongNote, 'id'>>, id: string = newSongId()): Song {
  const sorted = [...notes].sort((first, second) => first.startMs - second.startMs || first.pitch - second.pitch);
  const numbered = sorted.map((note, index) => ({ ...note, id: index }));
  const durationMs = numbered.reduce((latest, note) => Math.max(latest, note.startMs + note.durationMs), 0);
  return { id, title, durationMs, notes: numbered };
}
