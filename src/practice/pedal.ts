import type { SongNote } from '../song/song_model';

/** A bass note counts as a pedal change when no lower bass note starts this close to it. */
const BASS_WINDOW_MS = 500;
/** A note that starts this close before a change belongs to the new pedal, not the old one. */
const LEAD_IN_MS = 150;
/** With no bass note to clear it, a note stops ringing after this long. */
export const MAX_RING_MS = 4000;

/**
 * Guesses where a pianist would change the sustain pedal.
 * The pedal is not in the song file, so the bass line stands in for it: each time the left hand
 * lands on a new lowest note of its pattern, the harmony has most likely moved on.
 * Songs with no left-hand notes use all notes instead.
 */
export function pedalChangeTimes(notes: readonly SongNote[]): number[] {
  const leftHand = notes.filter((note) => note.hand === 'left');
  const bass = (leftHand.length > 0 ? leftHand : notes.slice()).sort((a, b) => a.startMs - b.startMs);
  const changes: number[] = [];
  let lastPitch = -1;
  let windowStart = 0;
  for (let index = 0; index < bass.length; index += 1) {
    const note = bass[index];
    while (bass[windowStart].startMs < note.startMs - BASS_WINDOW_MS) windowStart += 1;
    let isLowest = true;
    for (let other = windowStart; other < bass.length && bass[other].startMs <= note.startMs + BASS_WINDOW_MS; other += 1) {
      if (bass[other].pitch < note.pitch) {
        isLowest = false;
        break;
      }
    }
    if (!isLowest || changes[changes.length - 1] === note.startMs) continue;
    // The same bass note struck again soon after is the same harmony, so the pedal stays down.
    const sameHarmony = note.pitch === lastPitch && note.startMs - changes[changes.length - 1] < MAX_RING_MS;
    if (sameHarmony) continue;
    changes.push(note.startMs);
    lastPitch = note.pitch;
  }
  return changes;
}

/**
 * The song time at which a ringing note is let go.
 * It rings to the next pedal change, never less than its written length and never more than the cap.
 */
export function ringEndMs(note: SongNote, changes: readonly number[]): number {
  const writtenEnd = note.startMs + note.durationMs;
  const cap = Math.max(writtenEnd, note.startMs + MAX_RING_MS);
  let low = 0;
  let high = changes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (changes[middle] > note.startMs + LEAD_IN_MS) high = middle;
    else low = middle + 1;
  }
  const nextChange = low < changes.length ? changes[low] : Infinity;
  return Math.min(cap, Math.max(writtenEnd, nextChange));
}
