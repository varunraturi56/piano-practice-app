export interface VolumeLevel {
  id: string;
  label: string;
  /** How many times louder than the raw notes. */
  gain: number;
}

export const VOLUME_LEVELS: readonly VolumeLevel[] = [
  { id: 'normal', label: 'Normal', gain: 1 },
  { id: 'loud', label: 'Loud', gain: 2.2 },
  { id: 'louder', label: 'Louder', gain: 4 },
  { id: 'loudest', label: 'Loudest', gain: 7 },
];

/** Tablet speakers are quiet, so the app starts one step above the raw level. */
export const DEFAULT_VOLUME_ID = 'loud';

export function volumeLevelById(id: string | null): VolumeLevel {
  return VOLUME_LEVELS.find((level) => level.id === id) ?? VOLUME_LEVELS.find((level) => level.id === DEFAULT_VOLUME_ID)!;
}

let currentGain = volumeLevelById(null).gain;
const masters = new Map<AudioContext, GainNode>();

/**
 * Where every note of one audio context is sent. The volume is applied here, then a limiter
 * holds the peaks down so loud chords do not crackle.
 */
export function masterInput(context: AudioContext): AudioNode {
  let master = masters.get(context);
  if (!master) {
    master = context.createGain();
    master.gain.value = currentGain;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    master.connect(limiter).connect(context.destination);
    masters.set(context, master);
  }
  return master;
}

export function setMasterVolume(level: VolumeLevel): void {
  currentGain = level.gain;
  for (const [context, master] of masters) master.gain.setTargetAtTime(level.gain, context.currentTime, 0.02);
}
