import { describe, expect, it } from 'vitest';
import { keyboardRange, layoutKeys, pitchAt } from '../../src/render/keyboard_layout';

describe('keyboardRange', () => {
  it('widens a narrow range to three octaves on C boundaries', () => {
    expect(keyboardRange(60, 64)).toEqual({ low: 48, high: 84 });
  });
  it('rounds a wide range out to whole octaves', () => {
    expect(keyboardRange(30, 90)).toEqual({ low: 24, high: 96 });
  });
  it('stays inside the piano at the top end', () => {
    const range = keyboardRange(100, 108);
    expect(range.high).toBe(108);
    expect(range.high - range.low).toBeGreaterThanOrEqual(36);
  });
});

describe('layoutKeys', () => {
  const keys = layoutKeys(48, 84, 880);
  it('has 22 white keys from C3 to C6', () => {
    expect(keys.filter((key) => !key.isBlack)).toHaveLength(22);
    expect(keys).toHaveLength(37);
  });
  it('keeps every key inside the width', () => {
    for (const key of keys) {
      expect(key.x).toBeGreaterThanOrEqual(0);
      expect(key.x + key.width).toBeLessThanOrEqual(880 + 1e-6);
    }
  });
  it('makes black keys narrower than white keys', () => {
    const white = keys.find((key) => key.pitch === 48)!;
    const black = keys.find((key) => key.pitch === 49)!;
    expect(black.isBlack).toBe(true);
    expect(black.width).toBeLessThan(white.width);
  });
});

describe('pitchAt', () => {
  const keys = layoutKeys(48, 84, 880);
  const black = keys.find((key) => key.pitch === 49)!;
  const blackCentre = black.x + black.width / 2;
  it('returns the black key in the upper part', () => {
    expect(pitchAt(keys, blackCentre, 10, 100)).toBe(49);
  });
  it('returns the white key below the black key', () => {
    const pitch = pitchAt(keys, blackCentre, 90, 100);
    expect([48, 50]).toContain(pitch);
  });
  it('returns null outside the keyboard', () => {
    expect(pitchAt(keys, -5, 10, 100)).toBeNull();
    expect(pitchAt(keys, 10, 120, 100)).toBeNull();
  });
});
