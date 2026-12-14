import { Midi } from '@tonejs/midi';
import { splitByPitch } from './hand_split';
import { makeSong, SongLoadError, type Hand, type Song, type SongNote } from './song_model';

export interface TrackInfo {
  index: number;
  name: string;
  noteCount: number;
  isDrums: boolean;
}

const DRUM_CHANNEL = 9;
const NO_NOTES_MESSAGE = 'This file has no notes.';
const NOT_MIDI_MESSAGE = 'This file could not be read as MIDI.';

function parse(bytes: ArrayBuffer): Midi {
  if (bytes.byteLength === 0) throw new SongLoadError(NO_NOTES_MESSAGE);
  try {
    return new Midi(bytes);
  } catch {
    throw new SongLoadError(NOT_MIDI_MESSAGE);
  }
}

/** Every track that has notes, with its position in the file. */
export function listTracks(bytes: ArrayBuffer): TrackInfo[] {
  const midi = parse(bytes);
  const tracks: TrackInfo[] = [];
  midi.tracks.forEach((track, index) => {
    if (track.notes.length === 0) return;
    const isDrums = track.channel === DRUM_CHANNEL || track.instrument.percussion;
    tracks.push({
      index,
      name: track.name.trim() || `Track ${index + 1}`,
      noteCount: track.notes.length,
      isDrums,
    });
  });
  return tracks;
}

/** First non-drum track is the right hand, second is the left. */
export function defaultTracks(tracks: TrackInfo[]): { rightTrack: number; leftTrack: number | null } {
  const playable = tracks.filter((track) => !track.isDrums);
  if (playable.length === 0) throw new SongLoadError(NO_NOTES_MESSAGE);
  return { rightTrack: playable[0].index, leftTrack: playable[1]?.index ?? null };
}

/** Turns MIDI bytes into a Song. With no left track, hands are guessed by pitch. Pedal data is dropped. */
export function loadMidi(bytes: ArrayBuffer, title: string, rightTrack: number, leftTrack: number | null): Song {
  const midi = parse(bytes);
  const notes: Array<Omit<SongNote, 'id'>> = [];
  const addTrack = (index: number, hand: Hand): void => {
    const track = midi.tracks[index];
    if (!track) return;
    for (const note of track.notes) {
      notes.push({
        pitch: note.midi,
        startMs: note.time * 1000,
        durationMs: Math.max(30, note.duration * 1000),
        velocity: Math.round(note.velocity * 127),
        hand,
      });
    }
  };
  addTrack(rightTrack, 'right');
  if (leftTrack !== null && leftTrack !== rightTrack) addTrack(leftTrack, 'left');
  if (notes.length === 0) throw new SongLoadError(NO_NOTES_MESSAGE);
  const song = makeSong(title, notes);
  return leftTrack === null ? splitByPitch(song) : song;
}
