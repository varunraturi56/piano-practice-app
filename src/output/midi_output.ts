import type { NoteOutput } from './note_output';

const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;

/** Sends notes to every connected MIDI output, so the piano plays them in its own voice. */
export class MidiOutput implements NoteOutput {
  private sounding = new Set<number>();

  constructor(private readonly access: MIDIAccess) {}

  get hasDevice(): boolean {
    for (const output of this.access.outputs.values()) {
      if (output.state === 'connected') return true;
    }
    return false;
  }

  noteOn(pitch: number, velocity: number): void {
    this.sounding.add(pitch);
    this.send([NOTE_ON, pitch, Math.max(1, Math.min(127, Math.round(velocity)))]);
  }

  noteOff(pitch: number): void {
    this.sounding.delete(pitch);
    this.send([NOTE_OFF, pitch, 0]);
  }

  allOff(): void {
    for (const pitch of Array.from(this.sounding)) this.noteOff(pitch);
  }

  private send(message: number[]): void {
    for (const output of this.access.outputs.values()) {
      if (output.state !== 'connected') continue;
      try {
        output.send(message);
      } catch {
        // The device went away between the check and the send. The status line already shows it.
      }
    }
  }
}
