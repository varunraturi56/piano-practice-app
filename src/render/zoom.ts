import type { SongNote } from '../song/song_model';
import { keyboardRange } from './keyboard_layout';

/** Notes this far behind the play line still count, so the keyboard does not jump the moment they pass. */
export const ZOOM_BEHIND_MS = 1500;
/** Notes this far ahead count, so the keyboard has already moved before they arrive. */
export const ZOOM_AHEAD_MS = 6000;
/** Time shown on screen when zoomed in. Less time means taller bars. */
export const ZOOM_VISIBLE_MS = 2000;

/**
 * The keyboard range to show when zoomed in: only the octaves in use around the current position.
 * Returns null when no notes are near, so the caller keeps the range it has.
 */
export function zoomRange(notes: readonly SongNote[], positionMs: number): { low: number; high: number } | null {
  let lowest = Infinity;
  let highest = -Infinity;
  for (const note of notes) {
    if (note.startMs > positionMs + ZOOM_AHEAD_MS) break;
    if (note.startMs + note.durationMs < positionMs - ZOOM_BEHIND_MS) continue;
    lowest = Math.min(lowest, note.pitch);
    highest = Math.max(highest, note.pitch);
  }
  if (lowest === Infinity) return null;
  return keyboardRange(lowest, highest);
}
