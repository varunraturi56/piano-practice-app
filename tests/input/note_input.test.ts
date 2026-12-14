import { describe, expect, it } from 'vitest';
import { InputHub, type NoteInput, type NoteListener } from '../../src/input/note_input';
import { MidiInput, parseMidiMessage, type MidiStatus } from '../../src/input/midi_input';

class FakeInput implements NoteInput {
  listener: NoteListener | null = null;
  start(listener: NoteListener): void { this.listener = listener; }
  stop(): void { this.listener = null; }
}

describe('InputHub', () => {
  it('sends events from every input to one listener', () => {
    const first = new FakeInput();
    const second = new FakeInput();
    const hub = new InputHub();
    hub.add(first);
    hub.add(second);
    const seen: string[] = [];
    hub.start((event) => seen.push(`${event.type}:${event.pitch}`));
    first.listener!({ type: 'on', pitch: 60 });
    second.listener!({ type: 'off', pitch: 62 });
    expect(seen).toEqual(['on:60', 'off:62']);
  });
  it('stops every input', () => {
    const first = new FakeInput();
    const hub = new InputHub();
    hub.add(first);
    hub.start(() => {});
    hub.stop();
    expect(first.listener).toBeNull();
  });
  it('starts an input added after start', () => {
    const hub = new InputHub();
    hub.start(() => {});
    const late = new FakeInput();
    hub.add(late);
    expect(late.listener).not.toBeNull();
  });
});

describe('parseMidiMessage', () => {
  it('reads note on', () => {
    expect(parseMidiMessage(new Uint8Array([0x90, 60, 80]))).toEqual({ type: 'on', pitch: 60 });
  });
  it('reads note on from any channel', () => {
    expect(parseMidiMessage(new Uint8Array([0x93, 61, 1]))).toEqual({ type: 'on', pitch: 61 });
  });
  it('treats velocity 0 as note off', () => {
    expect(parseMidiMessage(new Uint8Array([0x90, 60, 0]))).toEqual({ type: 'off', pitch: 60 });
  });
  it('reads note off', () => {
    expect(parseMidiMessage(new Uint8Array([0x80, 60, 64]))).toEqual({ type: 'off', pitch: 60 });
  });
  it('ignores the sustain pedal and other messages', () => {
    expect(parseMidiMessage(new Uint8Array([0xb0, 64, 127]))).toBeNull();
    expect(parseMidiMessage(new Uint8Array([0xfe]))).toBeNull();
  });
});

interface FakePort { name: string; state: string; onmidimessage: ((event: { data: Uint8Array }) => void) | null; }

function fakeAccess(ports: FakePort[]) {
  return {
    inputs: new Map(ports.map((port, index) => [String(index), port])),
    outputs: new Map(),
    onstatechange: null as (() => void) | null,
  };
}

describe('MidiInput', () => {
  it('reports unsupported when the browser has no Web MIDI', async () => {
    const statuses: MidiStatus[] = [];
    const input = new MidiInput(null);
    input.onStatus((status) => statuses.push(status));
    input.start(() => {});
    await Promise.resolve();
    expect(statuses.at(-1)).toBe('unsupported');
  });
  it('reports denied when permission is refused', async () => {
    const statuses: MidiStatus[] = [];
    const input = new MidiInput(() => Promise.reject(new Error('no')));
    input.onStatus((status) => statuses.push(status));
    input.start(() => {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(statuses.at(-1)).toBe('denied');
  });
  it('connects, forwards notes, and follows the piano dropping off and returning', async () => {
    const port: FakePort = { name: 'FP-10', state: 'connected', onmidimessage: null };
    const access = fakeAccess([port]);
    const statuses: Array<[MidiStatus, string | null]> = [];
    const seen: string[] = [];
    const input = new MidiInput(() => Promise.resolve(access as unknown as MIDIAccess));
    input.onStatus((status, name) => statuses.push([status, name]));
    input.start((event) => seen.push(`${event.type}:${event.pitch}`));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(statuses.at(-1)).toEqual(['connected', 'FP-10']);
    port.onmidimessage!({ data: new Uint8Array([0x90, 64, 90]) });
    expect(seen).toEqual(['on:64']);

    access.inputs.clear();
    access.onstatechange!();
    expect(statuses.at(-1)).toEqual(['not_connected', null]);

    const returned: FakePort = { name: 'FP-10', state: 'connected', onmidimessage: null };
    access.inputs.set('0', returned);
    access.onstatechange!();
    expect(statuses.at(-1)).toEqual(['connected', 'FP-10']);
    returned.onmidimessage!({ data: new Uint8Array([0x80, 64, 0]) });
    expect(seen).toEqual(['on:64', 'off:64']);
  });
});
