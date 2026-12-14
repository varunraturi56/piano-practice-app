import type { PracticeHands, SongNote, Step } from './song_model';

export const CHORD_WINDOW_MS = 40;

/** Groups the practised notes into steps. Notes starting within the window of a step's first note join it. */
export function buildSteps(notes: SongNote[], hands: PracticeHands, windowMs: number = CHORD_WINDOW_MS): Step[] {
  const steps: Step[] = [];
  const practised = notes
    .filter((note) => hands === 'both' || note.hand === hands)
    .sort((first, second) => first.startMs - second.startMs);
  for (const note of practised) {
    const last = steps[steps.length - 1];
    if (last && note.startMs - last.timeMs <= windowMs) {
      if (!last.pitches.includes(note.pitch)) last.pitches.push(note.pitch);
      last.noteIds.push(note.id);
    } else {
      steps.push({ index: steps.length, timeMs: note.startMs, pitches: [note.pitch], noteIds: [note.id] });
    }
  }
  for (const step of steps) step.pitches.sort((first, second) => first - second);
  return steps;
}
