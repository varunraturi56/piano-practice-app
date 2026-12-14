/** Night Stage. Every colour and size the canvas uses lives here. */
export const theme = {
  background: '#070716',
  backgroundGlow: '#141432',
  laneLine: 'rgba(46, 46, 94, 0.55)',
  octaveLine: 'rgba(46, 46, 94, 1)',
  text: '#ebedeb',
  muted: '#9699bc',
  rightHand: '#35d0ea',
  leftHand: '#f5b90a',
  wrong: '#ff4d6d',
  held: '#73dcaa',
  playLine: '#ffffff',
  keyWhite: '#d8dae2',
  keyWhiteEdge: '#070716',
  keyBlack: '#0b0b1c',
  keyLabel: '#4a4d63',
  ink: '#141432',
  font: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  visibleMs: 3000,
  keyboardHeightRatio: 0.3,
  keyboardMinHeight: 88,
  keyboardMaxHeight: 190,
  barRadius: 7,
  barMinHeight: 12,
  whiteBarWidthRatio: 0.74,
  playLineWidth: 3,
  wrongFlashMs: 300,
} as const;

export function handColour(hand: 'right' | 'left'): string {
  return hand === 'right' ? theme.rightHand : theme.leftHand;
}
