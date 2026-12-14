import type { NoteEvent, NoteInput, NoteListener } from './note_input';

export type MidiStatus = 'unsupported' | 'denied' | 'not_connected' | 'connected';
export type MidiStatusListener = (status: MidiStatus, deviceName: string | null) => void;
export type MidiAccessRequest = () => Promise<MIDIAccess>;

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;

/** Turns raw MIDI bytes into a note event. Everything except note on and note off is ignored, pedal included. */
export function parseMidiMessage(data: Uint8Array | null): NoteEvent | null {
  if (!data || data.length < 3) return null;
  const kind = data[0] & 0xf0;
  const pitch = data[1];
  const velocity = data[2];
  if (kind === NOTE_ON && velocity > 0) return { type: 'on', pitch };
  if (kind === NOTE_OFF || kind === NOTE_ON) return { type: 'off', pitch };
  return null;
}

function browserRequest(): MidiAccessRequest | null {
  if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) return null;
  return () => navigator.requestMIDIAccess();
}

/** Listens to every connected MIDI input and keeps listening when devices come and go. */
export class MidiInput implements NoteInput {
  access: MIDIAccess | null = null;
  status: MidiStatus = 'not_connected';
  private listener: NoteListener | null = null;
  private statusListeners: MidiStatusListener[] = [];
  private request: MidiAccessRequest | null;

  constructor(request: MidiAccessRequest | null | undefined = undefined) {
    this.request = request === undefined ? browserRequest() : request;
  }

  onStatus(callback: MidiStatusListener): void {
    this.statusListeners.push(callback);
  }

  start(listener: NoteListener): void {
    this.listener = listener;
    if (this.access) {
      this.attach();
      return;
    }
    if (!this.request) {
      this.setStatus('unsupported', null);
      return;
    }
    this.request().then(
      (access) => {
        this.access = access;
        access.onstatechange = () => this.attach();
        this.attach();
      },
      () => this.setStatus('denied', null),
    );
  }

  stop(): void {
    this.listener = null;
    if (!this.access) return;
    for (const input of this.access.inputs.values()) input.onmidimessage = null;
  }

  private attach(): void {
    if (!this.access) return;
    let deviceName: string | null = null;
    for (const input of this.access.inputs.values()) {
      if (input.state !== 'connected') continue;
      deviceName ??= input.name ?? 'MIDI device';
      input.onmidimessage = (event) => {
        const note = parseMidiMessage(event.data);
        if (note && this.listener) this.listener(note);
      };
    }
    this.setStatus(deviceName ? 'connected' : 'not_connected', deviceName);
  }

  private setStatus(status: MidiStatus, deviceName: string | null): void {
    this.status = status;
    for (const callback of this.statusListeners) callback(status, deviceName);
  }
}
