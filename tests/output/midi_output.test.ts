import { describe, expect, it } from 'vitest';
import { MidiOutput } from '../../src/output/midi_output';

function fakeAccess() {
  const sent: number[][] = [];
  const port = { state: 'connected', send: (message: number[]) => sent.push(message) };
  const access = { outputs: new Map([['0', port]]) } as unknown as MIDIAccess;
  return { access, sent, port };
}

describe('MidiOutput', () => {
  it('sends note on and note off on channel 1', () => {
    const { access, sent } = fakeAccess();
    const output = new MidiOutput(access);
    output.noteOn(60, 80);
    output.noteOff(60);
    expect(sent).toEqual([[0x90, 60, 80], [0x80, 60, 0]]);
  });
  it('turns off only the notes it started', () => {
    const { access, sent } = fakeAccess();
    const output = new MidiOutput(access);
    output.noteOn(60, 80);
    output.noteOn(64, 80);
    output.noteOff(60);
    sent.length = 0;
    output.allOff();
    expect(sent).toEqual([[0x80, 64, 0]]);
  });
  it('never sends pedal messages and skips devices that have gone', () => {
    const { access, sent, port } = fakeAccess();
    const output = new MidiOutput(access);
    port.state = 'disconnected';
    output.noteOn(60, 80);
    expect(sent).toEqual([]);
    expect(output.hasDevice).toBe(false);
  });
});
