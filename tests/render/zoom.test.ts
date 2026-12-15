import { describe, expect, it } from 'vitest';
import { ZOOM_AHEAD_MS, ZOOM_BEHIND_MS, zoomRange } from '../../src/render/zoom';
import type { SongNote } from '../../src/song/song_model';

function note(pitch: number, startMs: number, durationMs = 200): SongNote {
  return { id: startMs, pitch, startMs, durationMs, velocity: 80, hand: 'right' };
}

describe('zoomRange', () => {
  const notes = [note(60, 0), note(64, 1000), note(96, 20000), note(30, 40000)];
  it('shows only the octaves in use near the position', () => {
    expect(zoomRange(notes, 0)).toEqual({ low: 48, high: 84 });
  });
  it('widens before a far note arrives', () => {
    const range = zoomRange(notes, 20000 - ZOOM_AHEAD_MS)!;
    expect(range.low <= 96 && range.high >= 96).toBe(true);
    expect(zoomRange(notes, 20000 - ZOOM_AHEAD_MS - 1)).toBeNull();
  });
  it('keeps a note in view for a moment after it ends', () => {
    expect(zoomRange(notes, 1200 + ZOOM_BEHIND_MS)).not.toBeNull();
    expect(zoomRange(notes, 1200 + ZOOM_BEHIND_MS + 1)).toBeNull();
  });
  it('counts a long note that is still sounding', () => {
    expect(zoomRange([note(36, 0, 30000), note(72, 20000)], 20000)).toEqual({ low: 36, high: 72 });
  });
  it('returns null for an empty stretch', () => {
    expect(zoomRange(notes, 10000)).toBeNull();
  });
});
