import { makeSong, type Song, type SongNote } from './song_model';

const BEAT_MS = 600;
// Ode to Joy (Beethoven, public domain). [pitch, length in beats]
const MELODY: Array<[number, number]> = [
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, 0.5], [62, 2],
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, 0.5], [60, 2],
];
const BASS: Array<[number, number]> = [
  [48, 4], [43, 4], [48, 4], [43, 4], [48, 4], [43, 4], [48, 4], [43, 2], [48, 2],
];

function line(sequence: Array<[number, number]>, hand: 'right' | 'left'): Array<Omit<SongNote, 'id'>> {
  let beat = 0;
  return sequence.map(([pitch, beats]) => {
    const note = { pitch, startMs: beat * BEAT_MS, durationMs: beats * BEAT_MS * 0.92, velocity: 80, hand };
    beat += beats;
    return note;
  });
}

/** A short built-in song, so the app can be tried without a file. */
export function makeDemoSong(): Song {
  return makeSong('Ode to Joy (demo)', [...line(MELODY, 'right'), ...line(BASS, 'left')], 'demo-ode-to-joy');
}
