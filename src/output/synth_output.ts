import { masterInput } from './master_volume';
import type { NoteOutput } from './note_output';

const ATTACK_SECONDS = 0.008;
const DECAY_SECONDS = 2.2;
const RELEASE_SECONDS = 0.18;
const PEAK_GAIN = 0.22;

interface Voice {
  oscillator: OscillatorNode;
  gain: GainNode;
}

/** A plain triangle-wave voice per note. Used when no piano is connected. */
export class SynthOutput implements NoteOutput {
  private context: AudioContext | null = null;
  private voices = new Map<number, Voice>();

  noteOn(pitch: number, velocity: number): void {
    const context = this.ensureContext();
    if (!context) return;
    this.noteOff(pitch);
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
    const peak = PEAK_GAIN * Math.max(0.2, Math.min(1, velocity / 127));
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + ATTACK_SECONDS);
    gain.gain.exponentialRampToValueAtTime(peak * 0.05, now + DECAY_SECONDS);
    oscillator.connect(gain).connect(masterInput(context));
    oscillator.start(now);
    this.voices.set(pitch, { oscillator, gain });
  }

  noteOff(pitch: number): void {
    const voice = this.voices.get(pitch);
    if (!voice || !this.context) return;
    this.voices.delete(pitch);
    const now = this.context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(Math.max(voice.gain.gain.value, 0.0001), now);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + RELEASE_SECONDS);
    voice.oscillator.stop(now + RELEASE_SECONDS + 0.02);
  }

  allOff(): void {
    for (const pitch of Array.from(this.voices.keys())) this.noteOff(pitch);
  }

  private ensureContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
    return this.context;
  }
}
