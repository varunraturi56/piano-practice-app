import { describe, expect, it } from 'vitest';
import { Transport } from '../../src/practice/transport';
import { makeSong, type Hand, type SongNote } from '../../src/song/song_model';

const note = (pitch: number, startMs: number, hand: Hand = 'right') =>
  ({ pitch, startMs, durationMs: 400, velocity: 80, hand });

function setUp(notes: Array<Omit<SongNote, 'id'>>, options: { wait?: boolean } = {}) {
  const transport = new Transport(makeSong('T', notes));
  transport.setWaitEnabled(options.wait ?? false);
  const auto: number[] = [];
  transport.onAutoNote = (played) => auto.push(played.pitch);
  transport.playing = true;
  return { transport, auto };
}

describe('Transport playback', () => {
  it('moves at the tempo', () => {
    const { transport } = setUp([note(60, 0), note(62, 5000)]);
    transport.setTempo(50);
    transport.tick(1000);
    expect(transport.positionMs).toBe(500);
  });
  it('does nothing while paused', () => {
    const { transport } = setUp([note(60, 0), note(62, 5000)]);
    transport.playing = false;
    transport.tick(1000);
    expect(transport.positionMs).toBe(0);
  });
  it('sounds each note once as it is crossed', () => {
    const { transport, auto } = setUp([note(60, 0), note(62, 500), note(64, 1000)]);
    transport.tick(600);
    expect(auto).toEqual([60, 62]);
    transport.tick(600);
    expect(auto).toEqual([60, 62, 64]);
  });
  it('stops at the end of the song', () => {
    const { transport } = setUp([note(60, 0)]);
    let ended = false;
    transport.onEnd = () => { ended = true; };
    transport.tick(5000);
    expect(transport.positionMs).toBe(400);
    expect(transport.playing).toBe(false);
    expect(ended).toBe(true);
  });
  it('seeks without replaying earlier notes', () => {
    const { transport, auto } = setUp([note(60, 0), note(62, 500), note(64, 1000)]);
    transport.seek(900);
    transport.tick(200);
    expect(auto).toEqual([64]);
  });
});

describe('Transport wait mode', () => {
  it('never moves past the current step until it is played', () => {
    const { transport } = setUp([note(60, 1000), note(62, 2000)], { wait: true });
    transport.tick(3000);
    expect(transport.positionMs).toBe(1000);
    expect(transport.isWaiting).toBe(true);
    transport.tick(3000);
    expect(transport.positionMs).toBe(1000);
    expect(transport.noteOn(60)).toBe('step_done');
    transport.tick(500);
    expect(transport.positionMs).toBe(1500);
    expect(transport.isWaiting).toBe(false);
  });
  it('glides at four times speed when a step is played early', () => {
    const { transport } = setUp([note(60, 2000), note(62, 9000)], { wait: true });
    expect(transport.noteOn(60)).toBe('step_done');
    transport.tick(100);
    expect(transport.positionMs).toBe(400);
    transport.tick(1000);
    expect(transport.positionMs).toBe(2000);
    transport.tick(100);
    expect(transport.positionMs).toBe(2100);
  });
  it('sounds the other hand in order while gliding', () => {
    const { transport, auto } = setUp(
      [note(40, 500, 'left'), note(43, 1000, 'left'), note(60, 2000), note(62, 9000)],
      { wait: true },
    );
    transport.setPracticeHands('right');
    transport.noteOn(60);
    transport.tick(1000);
    expect(auto).toEqual([40, 43]);
  });
  it('holds other-hand notes at the step time until the step is played', () => {
    const { transport, auto } = setUp([note(40, 1000, 'left'), note(60, 1000), note(62, 5000)], { wait: true });
    transport.setPracticeHands('right');
    transport.tick(2000);
    expect(auto).toEqual([]);
    transport.noteOn(60);
    transport.tick(100);
    expect(auto).toEqual([40]);
  });
  it('never stops with wait off', () => {
    const { transport } = setUp([note(60, 1000), note(62, 2000)], { wait: false });
    transport.tick(1500);
    expect(transport.positionMs).toBe(1500);
  });
  it('picks up the right step when wait is switched back on', () => {
    const { transport } = setUp([note(60, 1000), note(62, 2000), note(64, 3000)], { wait: false });
    transport.tick(1500);
    transport.setWaitEnabled(true);
    transport.tick(5000);
    expect(transport.positionMs).toBe(2000);
  });
});

describe('Transport hands', () => {
  const notes = [note(40, 100, 'left'), note(60, 200), note(43, 300, 'left'), note(62, 400)];
  it('sounds only the left hand when the right is practised', () => {
    const { transport, auto } = setUp(notes, { wait: false });
    transport.setPracticeHands('right');
    transport.tick(1000);
    expect(auto).toEqual([40, 43]);
  });
  it('sounds only the right hand when the left is practised', () => {
    const { transport, auto } = setUp(notes, { wait: false });
    transport.setPracticeHands('left');
    transport.tick(1000);
    expect(auto).toEqual([60, 62]);
  });
  it('sounds nothing with both hands and wait on', () => {
    const { transport, auto } = setUp(notes, { wait: true });
    for (const pitch of [40, 60, 43, 62]) {
      transport.tick(1000);
      transport.noteOn(pitch);
    }
    transport.tick(1000);
    expect(auto).toEqual([]);
  });
  it('sounds nothing when the other hand is muted', () => {
    const { transport, auto } = setUp(notes, { wait: false });
    transport.setPracticeHands('right');
    transport.otherHandMuted = true;
    transport.tick(1000);
    expect(auto).toEqual([]);
  });
  it('rebuilds steps at the current position when the hand changes', () => {
    const { transport } = setUp(notes, { wait: true });
    transport.seek(250);
    transport.setPracticeHands('right');
    expect(transport.steps.map((step) => step.pitches)).toEqual([[60], [62]]);
    transport.tick(1000);
    expect(transport.positionMs).toBe(400);
  });
});

describe('Transport tempo and loop', () => {
  it('clamps and rounds the tempo', () => {
    const { transport } = setUp([note(60, 0)]);
    transport.setTempo(23);
    expect(transport.tempo).toBe(0.25);
    transport.setTempo(62);
    expect(transport.tempo).toBe(0.6);
    transport.setTempo(140);
    expect(transport.tempo).toBe(1);
  });
  const loopNotes = [note(60, 0), note(62, 1100), note(64, 2000), note(65, 2900), note(67, 4000)];
  it('snaps a loop to step times', () => {
    const { transport } = setUp(loopNotes);
    expect(transport.setLoop(1000, 3000)).toBe(true);
    expect(transport.loop).toEqual({ startMs: 1100, endMs: 2900 });
  });
  it('jumps back to the start at the loop end', () => {
    const { transport } = setUp(loopNotes, { wait: false });
    transport.setLoop(1000, 3000);
    transport.seek(2800);
    transport.tick(200);
    expect(transport.positionMs).toBe(1100);
  });
  it('re-seeks the wait engine at the loop end', () => {
    const { transport } = setUp(loopNotes, { wait: true });
    transport.setLoop(1000, 3000);
    transport.seek(1100);
    transport.tick(10);
    transport.noteOn(62);
    transport.tick(5000);
    transport.noteOn(64);
    transport.tick(5000);
    expect(transport.positionMs).toBe(1100);
    expect(transport.engine.current()!.pitches).toEqual([62]);
  });
  it('refuses a loop that ends before it starts', () => {
    const { transport } = setUp(loopNotes);
    expect(transport.setLoop(3000, 1000)).toBe(false);
    expect(transport.loop).toBeNull();
  });
  it('refuses a loop with no step inside and keeps the old one', () => {
    const { transport } = setUp(loopNotes);
    transport.setLoop(1000, 3000);
    expect(transport.setLoop(1900, 2100)).toBe(false);
    expect(transport.loop).toEqual({ startMs: 1100, endMs: 2900 });
  });
  it('lets a loop run to the end of the song', () => {
    const { transport } = setUp(loopNotes);
    expect(transport.setLoop(2900, 4400)).toBe(true);
    expect(transport.loop).toEqual({ startMs: 2900, endMs: 4400 });
  });
  it('clears the loop', () => {
    const { transport } = setUp(loopNotes);
    transport.setLoop(1000, 3000);
    transport.clearLoop();
    expect(transport.loop).toBeNull();
  });
});
