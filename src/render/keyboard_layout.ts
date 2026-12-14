export interface KeyRect {
  pitch: number;
  isBlack: boolean;
  x: number;
  width: number;
}

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);
const LOWEST_C = 12;
const HIGHEST_C = 108;
const MIN_SPAN = 36;
const BLACK_WIDTH_RATIO = 0.6;
const BLACK_HEIGHT_RATIO = 0.6;

export function isBlackKey(pitch: number): boolean {
  return BLACK_PITCH_CLASSES.has(((pitch % 12) + 12) % 12);
}

/** Rounds a pitch range out to whole octaves (C to C), at least three octaves wide. */
export function keyboardRange(lowPitch: number, highPitch: number): { low: number; high: number } {
  let low = Math.max(LOWEST_C, Math.floor(lowPitch / 12) * 12);
  let high = Math.min(HIGHEST_C, Math.ceil(highPitch / 12) * 12);
  if (high <= low) {
    high = Math.min(HIGHEST_C, low + 12);
  }
  let extendDown = true;
  while (high - low < MIN_SPAN) {
    const canGoDown = low - 12 >= LOWEST_C;
    const canGoUp = high + 12 <= HIGHEST_C;
    if ((extendDown && canGoDown) || !canGoUp) {
      low -= 12;
    } else {
      high += 12;
    }
    extendDown = !extendDown;
  }
  return { low, high };
}

/** Key rectangles for every pitch from low to high inclusive. Both ends must be white keys. */
export function layoutKeys(low: number, high: number, widthPx: number): KeyRect[] {
  let whiteCount = 0;
  for (let pitch = low; pitch <= high; pitch += 1) {
    if (!isBlackKey(pitch)) whiteCount += 1;
  }
  const whiteWidth = widthPx / whiteCount;
  const blackWidth = whiteWidth * BLACK_WIDTH_RATIO;
  const keys: KeyRect[] = [];
  let whiteIndex = 0;
  for (let pitch = low; pitch <= high; pitch += 1) {
    if (isBlackKey(pitch)) {
      keys.push({ pitch, isBlack: true, x: whiteIndex * whiteWidth - blackWidth / 2, width: blackWidth });
    } else {
      keys.push({ pitch, isBlack: false, x: whiteIndex * whiteWidth, width: whiteWidth });
      whiteIndex += 1;
    }
  }
  return keys;
}

/** The pitch under a point. y is measured from the top of the keyboard. Black keys win in their own area. */
export function pitchAt(keys: KeyRect[], x: number, y: number, keyboardHeight: number): number | null {
  if (y < 0 || y > keyboardHeight) return null;
  const inside = (key: KeyRect) => x >= key.x && x < key.x + key.width;
  if (y <= keyboardHeight * BLACK_HEIGHT_RATIO) {
    const black = keys.find((key) => key.isBlack && inside(key));
    if (black) return black.pitch;
  }
  const white = keys.find((key) => !key.isBlack && inside(key));
  return white ? white.pitch : null;
}

export { BLACK_HEIGHT_RATIO };
