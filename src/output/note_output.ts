/** Anything that can sound a note: the piano over MIDI, or the built-in browser sound. */
export interface NoteOutput {
  noteOn(pitch: number, velocity: number): void;
  noteOff(pitch: number): void;
  allOff(): void;
}
