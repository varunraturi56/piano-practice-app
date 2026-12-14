import { describe, expect, it } from 'vitest';
import { defaultTracks, listTracks, loadMidi } from '../../src/song/midi_loader';
import { SongLoadError } from '../../src/song/song_model';
import { makeMidi } from '../fixtures/make_midi';

describe('loadMidi', () => {
  it('reads a two-track file as right then left hand, sorted by time', () => {
    const bytes = makeMidi([
      { name: 'Right', notes: [{ pitch: 72, ticks: 480 }, { pitch: 76, ticks: 0 }] },
      { name: 'Left', notes: [{ pitch: 48, ticks: 0 }] },
    ]);
    const song = loadMidi(bytes, 'Test', 0, 1);
    expect(song.title).toBe('Test');
    expect(song.notes.map((note) => [note.pitch, note.hand])).toEqual([[48, 'left'], [76, 'right'], [72, 'right']]);
    expect(song.notes.map((note) => note.id)).toEqual([0, 1, 2]);
  });
  it('applies the tempo to note times', () => {
    const fast = loadMidi(makeMidi([{ notes: [{ pitch: 60, ticks: 0 }, { pitch: 62, ticks: 480 }] }], 120), 'Fast', 0, null);
    expect(fast.notes[1].startMs).toBeCloseTo(500, 0);
    expect(fast.durationMs).toBeCloseTo(1000, 0);
    const slow = loadMidi(makeMidi([{ notes: [{ pitch: 60, ticks: 0 }, { pitch: 62, ticks: 480 }] }], 60), 'Slow', 0, null);
    expect(slow.notes[1].startMs).toBeCloseTo(1000, 0);
  });
  it('splits a one-track file by pitch at middle C', () => {
    const song = loadMidi(makeMidi([{ notes: [{ pitch: 59, ticks: 0 }, { pitch: 60, ticks: 0 }] }]), 'One', 0, null);
    expect(song.notes.map((note) => note.hand)).toEqual(['left', 'right']);
  });
  it('throws a plain error for bytes that are not MIDI', () => {
    expect(() => loadMidi(new Uint8Array([1, 2, 3, 4, 5]).buffer, 'Bad', 0, null)).toThrow(SongLoadError);
    expect(() => listTracks(new Uint8Array([1, 2, 3, 4, 5]).buffer)).toThrow(SongLoadError);
  });
  it('throws "This file has no notes." for an empty file', () => {
    expect(() => loadMidi(makeMidi([{ notes: [] }]), 'Empty', 0, null)).toThrow('This file has no notes.');
    expect(() => loadMidi(new ArrayBuffer(0), 'Empty', 0, null)).toThrow(SongLoadError);
  });
});

describe('listTracks', () => {
  const bytes = makeMidi([
    { name: 'Piano RH', notes: [{ pitch: 72, ticks: 0 }, { pitch: 74, ticks: 480 }] },
    { name: 'Silent', notes: [] },
    { name: 'Drums', channel: 9, notes: [{ pitch: 36, ticks: 0 }] },
    { name: 'Piano LH', notes: [{ pitch: 48, ticks: 0 }] },
  ]);
  it('lists only tracks with notes and flags drums', () => {
    const tracks = listTracks(bytes);
    expect(tracks.map((track) => [track.index, track.name, track.noteCount, track.isDrums])).toEqual([
      [0, 'Piano RH', 2, false],
      [2, 'Drums', 1, true],
      [3, 'Piano LH', 1, false],
    ]);
  });
  it('picks the first two non-drum tracks by default', () => {
    expect(defaultTracks(listTracks(bytes))).toEqual({ rightTrack: 0, leftTrack: 3 });
    expect(defaultTracks(listTracks(makeMidi([{ notes: [{ pitch: 60, ticks: 0 }] }])))).toEqual({ rightTrack: 0, leftTrack: null });
  });
});
