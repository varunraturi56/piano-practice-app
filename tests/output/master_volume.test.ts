import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUME_ID, VOLUME_LEVELS, volumeLevelById } from '../../src/output/master_volume';

describe('volume levels', () => {
  it('falls back to the default for a missing or unknown saved value', () => {
    expect(volumeLevelById(null).id).toBe(DEFAULT_VOLUME_ID);
    expect(volumeLevelById('nonsense').id).toBe(DEFAULT_VOLUME_ID);
  });
  it('gets louder with each step', () => {
    const gains = VOLUME_LEVELS.map((level) => level.gain);
    expect(gains).toEqual([...gains].sort((a, b) => a - b));
    expect(volumeLevelById('loudest').gain).toBeGreaterThan(volumeLevelById('loud').gain);
  });
});
