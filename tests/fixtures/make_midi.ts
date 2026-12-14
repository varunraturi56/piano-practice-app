import { Midi } from '@tonejs/midi';

export interface FixtureNote { pitch: number; ticks: number; durationTicks?: number; }
export interface FixtureTrack { name?: string; channel?: number; notes: FixtureNote[]; }

/** Builds a small MIDI file in memory. 480 ticks is one crotchet. */
export function makeMidi(tracks: FixtureTrack[], bpm = 120): ArrayBuffer {
  const midi = new Midi();
  midi.header.setTempo(bpm);
  for (const spec of tracks) {
    const track = midi.addTrack();
    track.name = spec.name ?? '';
    if (spec.channel !== undefined) track.channel = spec.channel;
    for (const note of spec.notes) {
      track.addNote({ midi: note.pitch, ticks: note.ticks, durationTicks: note.durationTicks ?? 480, velocity: 0.7 });
    }
  }
  const bytes = midi.toArray();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
