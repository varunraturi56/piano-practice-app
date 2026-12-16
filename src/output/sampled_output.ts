import { masterInput } from './master_volume';
import type { NoteOutput } from './note_output';
import { SynthOutput } from './synth_output';

export interface Sound {
  id: string;
  label: string;
  /** Folder under public/sounds, or null for the built-in plain tone. */
  folder: string | null;
  /** Seconds a note takes to fade once it is let go. */
  releaseSeconds: number;
}

/** Recordings come from the FluidR3 GM SoundFont (Creative Commons Attribution 3.0). */
export const SOUNDS: readonly Sound[] = [
  { id: 'grand_piano', label: 'Grand piano', folder: 'acoustic_grand_piano', releaseSeconds: 0.35 },
  { id: 'electric_piano', label: 'Electric piano', folder: 'electric_piano_1', releaseSeconds: 0.3 },
  { id: 'strings', label: 'Strings', folder: 'string_ensemble_1', releaseSeconds: 0.4 },
  { id: 'flute', label: 'Flute', folder: 'flute', releaseSeconds: 0.2 },
  { id: 'violin', label: 'Violin', folder: 'violin', releaseSeconds: 0.25 },
  { id: 'music_box', label: 'Music box', folder: 'music_box', releaseSeconds: 0.5 },
  { id: 'plain', label: 'Plain tone', folder: null, releaseSeconds: 0.18 },
];

export const LOWEST_SAMPLE = 21;
export const HIGHEST_SAMPLE = 108;
export const SAMPLE_STEP = 3;
const PEAK_GAIN = 0.5;

/** The recorded pitch closest to the wanted one. One key in three is recorded. */
export function nearestSample(pitch: number): number {
  const clamped = Math.min(HIGHEST_SAMPLE, Math.max(LOWEST_SAMPLE, pitch));
  return LOWEST_SAMPLE + Math.round((clamped - LOWEST_SAMPLE) / SAMPLE_STEP) * SAMPLE_STEP;
}

/** How much faster or slower a recording must play to sound at the wanted pitch. */
export function playbackRate(pitch: number, samplePitch: number): number {
  return 2 ** ((pitch - samplePitch) / 12);
}

export function soundById(id: string | null): Sound {
  return SOUNDS.find((sound) => sound.id === id) ?? SOUNDS[0];
}

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  releaseSeconds: number;
}

/**
 * Plays recorded instruments through the phone or computer speaker.
 * Until a sound has loaded, or if it cannot load, the plain tone plays instead.
 */
export class SampledOutput implements NoteOutput {
  private context: AudioContext | null = null;
  private readonly fallback = new SynthOutput();
  private readonly loaded = new Map<string, Map<number, AudioBuffer>>();
  private readonly loading = new Set<string>();
  private voices = new Map<number, Voice>();
  private sound: Sound = SOUNDS[0];
  /** Called when the chosen sound finishes loading or fails to load. */
  onLoadChange: () => void = () => {};

  constructor(private readonly baseUrl: string) {}

  get current(): Sound {
    return this.sound;
  }

  /** True while the chosen sound is still being fetched. */
  get isLoading(): boolean {
    return this.loading.has(this.sound.id);
  }

  setSound(id: string): void {
    this.allOff();
    this.sound = soundById(id);
    void this.load(this.sound);
  }

  noteOn(pitch: number, velocity: number): void {
    const buffers = this.loaded.get(this.sound.id);
    const context = this.ensureContext();
    if (!buffers || !context) {
      this.fallback.noteOn(pitch, velocity);
      return;
    }
    this.noteOff(pitch);
    const samplePitch = nearestSample(pitch);
    const buffer = buffers.get(samplePitch);
    if (!buffer) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate(pitch, samplePitch);
    gain.gain.value = PEAK_GAIN * Math.max(0.25, Math.min(1, velocity / 127));
    source.connect(gain).connect(masterInput(context));
    source.start();
    this.voices.set(pitch, { source, gain, releaseSeconds: this.sound.releaseSeconds });
  }

  noteOff(pitch: number): void {
    this.fallback.noteOff(pitch);
    const voice = this.voices.get(pitch);
    if (!voice || !this.context) return;
    this.voices.delete(pitch);
    const now = this.context.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setValueAtTime(Math.max(voice.gain.gain.value, 0.0001), now);
    voice.gain.gain.exponentialRampToValueAtTime(0.0001, now + voice.releaseSeconds);
    voice.source.stop(now + voice.releaseSeconds + 0.02);
  }

  allOff(): void {
    this.fallback.allOff();
    for (const pitch of Array.from(this.voices.keys())) this.noteOff(pitch);
  }

  private async load(sound: Sound): Promise<void> {
    if (!sound.folder || this.loaded.has(sound.id) || this.loading.has(sound.id)) return;
    const context = this.ensureContext();
    if (!context) return;
    this.loading.add(sound.id);
    this.onLoadChange();
    try {
      const pitches: number[] = [];
      for (let pitch = LOWEST_SAMPLE; pitch <= HIGHEST_SAMPLE; pitch += SAMPLE_STEP) pitches.push(pitch);
      const buffers = await Promise.all(
        pitches.map(async (pitch) => {
          const response = await fetch(`${this.baseUrl}sounds/${sound.folder}/${pitch}.mp3`);
          if (!response.ok) throw new Error(`Sound file missing: ${sound.folder}/${pitch}`);
          return context.decodeAudioData(await response.arrayBuffer());
        }),
      );
      this.loaded.set(sound.id, new Map(pitches.map((pitch, index) => [pitch, buffers[index]])));
    } catch {
      // No network on first use, or a broken file. The plain tone keeps playing.
    } finally {
      this.loading.delete(sound.id);
      this.onLoadChange();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
    return this.context;
  }
}
