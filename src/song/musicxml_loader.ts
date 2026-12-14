import { strFromU8, unzipSync } from 'fflate';
import { splitByPitch } from './hand_split';
import { makeSong, SongLoadError, type Hand, type Song } from './song_model';

const DEFAULT_BPM = 120;
const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOT_MUSICXML_MESSAGE = 'This file could not be read as MusicXML.';
const NO_NOTES_MESSAGE = 'This file has no notes.';

interface RawNote {
  pitch: number;
  startBeat: number;
  durationBeats: number;
  partIndex: number;
  staff: number | null;
}

interface TempoMark {
  beat: number;
  bpm: number;
}

const tag = (element: Element): string => element.tagName.toLowerCase();
const child = (element: Element, name: string): Element | null =>
  Array.from(element.children).find((candidate) => tag(candidate) === name) ?? null;
const childNumber = (element: Element, name: string): number | null => {
  const text = child(element, name)?.textContent;
  const value = text === undefined || text === null ? NaN : Number(text);
  return Number.isFinite(value) ? value : null;
};

function readPitch(noteElement: Element): number | null {
  const pitchElement = child(noteElement, 'pitch');
  if (!pitchElement) return null;
  const step = child(pitchElement, 'step')?.textContent?.trim().toUpperCase() ?? '';
  const octave = childNumber(pitchElement, 'octave');
  if (!(step in STEP_SEMITONES) || octave === null) return null;
  return (octave + 1) * 12 + STEP_SEMITONES[step] + (childNumber(pitchElement, 'alter') ?? 0);
}

function readTempo(element: Element): number | null {
  const sounds = tag(element) === 'sound' ? [element] : Array.from(element.getElementsByTagName('sound'));
  for (const sound of sounds) {
    const tempo = Number(sound.getAttribute('tempo'));
    if (Number.isFinite(tempo) && tempo > 0) return tempo;
  }
  return null;
}

function readPart(part: Element, partIndex: number, notes: RawNote[], tempos: TempoMark[]): void {
  let divisions = 1;
  let cursor = 0;
  let lastStart = 0;
  const openTies = new Map<string, RawNote>();

  for (const measure of Array.from(part.children).filter((element) => tag(element) === 'measure')) {
    let measureEnd = cursor;
    for (const element of Array.from(measure.children)) {
      const name = tag(element);
      if (name === 'attributes') {
        divisions = childNumber(element, 'divisions') ?? divisions;
      } else if (name === 'direction' || name === 'sound') {
        const bpm = readTempo(element);
        if (bpm !== null) tempos.push({ beat: cursor, bpm });
      } else if (name === 'backup') {
        cursor -= (childNumber(element, 'duration') ?? 0) / divisions;
      } else if (name === 'forward') {
        cursor += (childNumber(element, 'duration') ?? 0) / divisions;
      } else if (name === 'note') {
        if (child(element, 'grace')) continue;
        const durationBeats = (childNumber(element, 'duration') ?? 0) / divisions;
        const isChord = child(element, 'chord') !== null;
        const startBeat = isChord ? lastStart : cursor;
        if (!isChord) {
          lastStart = cursor;
          cursor += durationBeats;
        }
        const pitch = readPitch(element);
        if (pitch !== null) {
          const staff = childNumber(element, 'staff');
          const tieTypes = Array.from(element.children)
            .filter((candidate) => tag(candidate) === 'tie')
            .map((tie) => tie.getAttribute('type'));
          const tieKey = `${staff ?? 0}|${pitch}`;
          const tiedFrom = tieTypes.includes('stop') ? openTies.get(tieKey) : undefined;
          if (tiedFrom) {
            tiedFrom.durationBeats = startBeat + durationBeats - tiedFrom.startBeat;
            if (!tieTypes.includes('start')) openTies.delete(tieKey);
          } else {
            const note: RawNote = { pitch, startBeat, durationBeats, partIndex, staff };
            notes.push(note);
            if (tieTypes.includes('start')) openTies.set(tieKey, note);
          }
        }
      }
      measureEnd = Math.max(measureEnd, cursor);
    }
    cursor = measureEnd;
  }
}

function beatToMs(beat: number, tempos: TempoMark[]): number {
  let milliseconds = 0;
  let previousBeat = 0;
  let bpm = DEFAULT_BPM;
  for (const mark of tempos) {
    if (mark.beat >= beat) break;
    milliseconds += ((mark.beat - previousBeat) * 60000) / bpm;
    previousBeat = mark.beat;
    bpm = mark.bpm;
  }
  return milliseconds + ((beat - previousBeat) * 60000) / bpm;
}

/**
 * Reads a score-partwise MusicXML file. Top staff is the right hand, bottom staff the left.
 * Repeats are played once. Grace notes are skipped. Tied notes become one note.
 */
export function loadMusicXml(xml: string, title: string): Song {
  let root: Element | undefined;
  try {
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    root = Array.from(document.getElementsByTagName('*')).find((element) => tag(element) === 'score-partwise');
  } catch {
    root = undefined;
  }
  if (!root) throw new SongLoadError(NOT_MUSICXML_MESSAGE);

  const rawNotes: RawNote[] = [];
  const tempos: TempoMark[] = [];
  const parts = Array.from(root.children).filter((element) => tag(element) === 'part');
  parts.forEach((part, partIndex) => readPart(part, partIndex, rawNotes, tempos));
  if (rawNotes.length === 0) throw new SongLoadError(NO_NOTES_MESSAGE);

  tempos.sort((first, second) => first.beat - second.beat);
  const hasStaves = rawNotes.some((note) => note.staff !== null);
  const handOf = (note: RawNote): Hand => {
    if (hasStaves) return (note.staff ?? 1) <= 1 ? 'right' : 'left';
    return note.partIndex === 0 ? 'right' : 'left';
  };

  const song = makeSong(
    title,
    rawNotes.map((note) => {
      const startMs = beatToMs(note.startBeat, tempos);
      const endMs = beatToMs(note.startBeat + note.durationBeats, tempos);
      return { pitch: note.pitch, startMs, durationMs: Math.max(30, endMs - startMs), velocity: 80, hand: handOf(note) };
    }),
  );
  return !hasStaves && parts.length < 2 ? splitByPitch(song) : song;
}

/** Pulls the score out of a compressed .mxl file. */
export function unzipMxl(bytes: ArrayBuffer): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(bytes));
  } catch {
    throw new SongLoadError(NOT_MUSICXML_MESSAGE);
  }
  const container = files['META-INF/container.xml'];
  const rootPath = container ? /full-path="([^"]+)"/.exec(strFromU8(container))?.[1] : undefined;
  const fallback = Object.keys(files).find(
    (path) => !path.startsWith('META-INF/') && /\.(xml|musicxml)$/i.test(path),
  );
  const scorePath = rootPath && files[rootPath] ? rootPath : fallback;
  if (!scorePath) throw new SongLoadError(NOT_MUSICXML_MESSAGE);
  return strFromU8(files[scorePath]);
}
