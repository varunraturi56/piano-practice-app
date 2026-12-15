import type { NoteEvent, NoteInput, NoteListener } from '../input/note_input';
import { pitchClassName, pitchName, type Hand, type Song, type SongNote } from '../song/song_model';
import { BLACK_HEIGHT_RATIO, layoutKeys, pitchAt, type KeyRect } from './keyboard_layout';
import { handColour, theme } from './theme';

export interface RenderState {
  song: Song;
  positionMs: number;
  /** Keys that are down right now. */
  held: Set<number>;
  /** Keys the app itself is playing right now, with the hand that plays each. */
  playing: Map<number, Hand>;
  /** Keys the song is waiting for, with the hand that plays each. */
  due: Map<number, Hand>;
  /** Notes of the step the song is waiting for. */
  dueNoteIds: Set<number>;
  wrong: Set<number>;
  waiting: boolean;
  editMode: boolean;
  nowMs: number;
}

interface BarRect {
  note: SongNote;
  x: number;
  y: number;
  width: number;
  height: number;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const corner = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.roundRect(x, y, width, height, corner);
}

/** Draws the falling notes, the play line and the keyboard. Also turns touches on the keys into notes. */
export class PracticeCanvas implements NoteInput {
  onNoteTap: (noteId: number) => void = () => {};

  private context: CanvasRenderingContext2D;
  private keys: KeyRect[] = [];
  private keyByPitch = new Map<number, KeyRect>();
  /** How much song time fits between the top of the screen and the play line. */
  private visibleMs: number = theme.visibleMs;
  private low = 48;
  private high = 84;
  private width = 0;
  private height = 0;
  private listener: NoteListener | null = null;
  private pointerPitches = new Map<number, number>();
  private lastState: RenderState | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d')!;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerup', this.handlePointerEnd);
    canvas.addEventListener('pointercancel', this.handlePointerEnd);
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  start(listener: NoteListener): void {
    this.listener = listener;
  }

  stop(): void {
    this.listener = null;
  }

  setVisibleMs(visibleMs: number): void {
    this.visibleMs = visibleMs;
  }

  setRange(low: number, high: number): void {
    if (low === this.low && high === this.high) return;
    this.low = low;
    this.high = high;
    this.relayout();
  }

  /** Matches the drawing surface to the element's size on screen. */
  resize(): void {
    const ratio = window.devicePixelRatio || 1;
    const bounds = this.canvas.getBoundingClientRect();
    this.width = bounds.width;
    this.height = bounds.height;
    this.canvas.width = Math.round(bounds.width * ratio);
    this.canvas.height = Math.round(bounds.height * ratio);
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.relayout();
  }

  /** The id of the note bar under a point, topmost first. */
  noteAt(x: number, y: number): number | null {
    if (!this.lastState) return null;
    const bars = this.visibleBars(this.lastState);
    for (let index = bars.length - 1; index >= 0; index -= 1) {
      const bar = bars[index];
      const slack = 6;
      if (x >= bar.x - slack && x <= bar.x + bar.width + slack && y >= bar.y - slack && y <= bar.y + bar.height + slack) {
        return bar.note.id;
      }
    }
    return null;
  }

  render(state: RenderState): void {
    this.lastState = state;
    if (this.width === 0 || this.height === 0) return;
    const context = this.context;
    const playLineY = this.playLineY;

    const sky = context.createLinearGradient(0, 0, 0, playLineY);
    sky.addColorStop(0, theme.background);
    sky.addColorStop(1, theme.backgroundGlow);
    context.fillStyle = sky;
    context.fillRect(0, 0, this.width, this.height);

    this.drawLanes(playLineY);

    context.save();
    context.beginPath();
    context.rect(0, 0, this.width, playLineY);
    context.clip();
    for (const bar of this.visibleBars(state)) this.drawBar(bar, state);
    context.restore();

    this.drawKeyboard(state, playLineY);
    this.drawPlayLine(state, playLineY);
  }

  private get keyboardHeight(): number {
    const wanted = this.height * theme.keyboardHeightRatio;
    return Math.min(theme.keyboardMaxHeight, Math.max(theme.keyboardMinHeight, wanted));
  }

  private get playLineY(): number {
    return this.height - this.keyboardHeight;
  }

  private relayout(): void {
    this.keys = layoutKeys(this.low, this.high, this.width);
    this.keyByPitch = new Map(this.keys.map((key) => [key.pitch, key]));
  }

  private visibleBars(state: RenderState): BarRect[] {
    const playLineY = this.playLineY;
    const pixelsPerMs = playLineY / this.visibleMs;
    const bars: BarRect[] = [];
    for (const note of state.song.notes) {
      if (note.startMs > state.positionMs + this.visibleMs) break;
      const key = this.keyByPitch.get(note.pitch);
      if (!key) continue;
      const bottom = playLineY - (note.startMs - state.positionMs) * pixelsPerMs;
      const height = Math.max(theme.barMinHeight, note.durationMs * pixelsPerMs - 2);
      const top = bottom - height;
      if (top > playLineY) continue;
      const width = key.isBlack ? key.width : key.width * theme.whiteBarWidthRatio;
      bars.push({ note, x: key.x + (key.width - width) / 2, y: top, width, height });
    }
    return bars;
  }

  private drawLanes(playLineY: number): void {
    const context = this.context;
    for (const key of this.keys) {
      if (key.isBlack) continue;
      const isOctaveStart = key.pitch % 12 === 0;
      context.fillStyle = isOctaveStart ? theme.octaveLine : theme.laneLine;
      context.fillRect(Math.round(key.x), 0, 1, playLineY);
    }
  }

  private drawBar(bar: BarRect, state: RenderState): void {
    const context = this.context;
    const colour = handColour(bar.note.hand);
    const isDue = state.waiting && state.dueNoteIds.has(bar.note.id);
    context.save();
    if (isDue) {
      context.shadowColor = colour;
      context.shadowBlur = 18;
    }
    context.globalAlpha = isDue ? 1 : 0.82;
    context.fillStyle = colour;
    roundedRect(context, bar.x, bar.y, bar.width, bar.height, theme.barRadius);
    context.fill();
    context.restore();

    if (state.editMode) {
      context.strokeStyle = theme.text;
      context.lineWidth = 1.5;
      roundedRect(context, bar.x, bar.y, bar.width, bar.height, theme.barRadius);
      context.stroke();
    }

    const fontSize = Math.min(18, Math.max(11, bar.width * 0.62));
    if (bar.height >= fontSize + 8 && bar.width >= 14) {
      context.fillStyle = theme.ink;
      context.font = `700 ${fontSize}px ${theme.font}`;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.fillText(pitchClassName(bar.note.pitch), bar.x + bar.width / 2, bar.y + bar.height - 6);
    }
  }

  private drawKeyboard(state: RenderState, top: number): void {
    const context = this.context;
    const height = this.keyboardHeight;
    context.fillStyle = theme.keyWhiteEdge;
    context.fillRect(0, top, this.width, height);

    const fillFor = (pitch: number, base: string): string => {
      if (state.wrong.has(pitch)) return theme.wrong;
      const dueHand = state.due.get(pitch);
      if (dueHand) return handColour(dueHand);
      if (state.held.has(pitch)) return theme.held;
      const playingHand = state.playing.get(pitch);
      if (playingHand) return handColour(playingHand);
      return base;
    };

    for (const key of this.keys.filter((candidate) => !candidate.isBlack)) {
      context.fillStyle = fillFor(key.pitch, theme.keyWhite);
      roundedRect(context, key.x + 1, top, key.width - 2, height - 2, 5);
      context.fill();
      this.drawKeyLabel(key, state, top, height);
    }
    const blackHeight = height * BLACK_HEIGHT_RATIO;
    for (const key of this.keys.filter((candidate) => candidate.isBlack)) {
      context.fillStyle = theme.keyWhiteEdge;
      context.fillRect(key.x - 1, top, key.width + 2, blackHeight + 1);
      context.fillStyle = fillFor(key.pitch, theme.keyBlack);
      roundedRect(context, key.x, top, key.width, blackHeight, 4);
      context.fill();
      this.drawKeyLabel(key, state, top, blackHeight);
    }
  }

  private drawKeyLabel(key: KeyRect, state: RenderState, top: number, keyHeight: number): void {
    const context = this.context;
    const isWrong = state.wrong.has(key.pitch);
    const isDue = state.due.has(key.pitch);
    const isOctaveStart = key.pitch % 12 === 0 && !key.isBlack;
    if (!isWrong && !isDue && !isOctaveStart) return;
    const centreX = key.x + key.width / 2;
    const baseY = top + keyHeight - 9;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    if (isWrong) {
      const arm = Math.min(7, key.width * 0.28);
      context.strokeStyle = theme.ink;
      context.lineWidth = 3;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(centreX - arm, baseY - arm * 2);
      context.lineTo(centreX + arm, baseY);
      context.moveTo(centreX + arm, baseY - arm * 2);
      context.lineTo(centreX - arm, baseY);
      context.stroke();
    } else if (isDue) {
      const fontSize = Math.min(18, Math.max(10, key.width * 0.5));
      context.fillStyle = theme.ink;
      context.font = `800 ${fontSize}px ${theme.font}`;
      context.fillText(key.isBlack ? pitchClassName(key.pitch) : pitchName(key.pitch), centreX, baseY);
    } else {
      const fontSize = Math.min(13, Math.max(9, key.width * 0.4));
      context.fillStyle = theme.keyLabel;
      context.font = `600 ${fontSize}px ${theme.font}`;
      context.fillText(pitchName(key.pitch), centreX, baseY);
    }
  }

  private drawPlayLine(state: RenderState, playLineY: number): void {
    const context = this.context;
    const pulse = state.waiting ? 0.55 + 0.45 * Math.sin(state.nowMs / 220) : 1;
    context.save();
    context.shadowColor = theme.playLine;
    context.shadowBlur = state.waiting ? 16 : 8;
    context.globalAlpha = pulse;
    context.fillStyle = theme.playLine;
    context.fillRect(0, playLineY - theme.playLineWidth / 2, this.width, theme.playLineWidth);
    context.restore();
  }

  private pointerPosition(event: PointerEvent): { x: number; y: number } {
    const bounds = this.canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  private keyUnder(event: PointerEvent): number | null {
    const { x, y } = this.pointerPosition(event);
    return pitchAt(this.keys, x, y - this.playLineY, this.keyboardHeight);
  }

  private emit(event: NoteEvent): void {
    if (this.listener) this.listener(event);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    event.preventDefault();
    const pitch = this.keyUnder(event);
    if (pitch !== null) {
      this.canvas.setPointerCapture(event.pointerId);
      this.pointerPitches.set(event.pointerId, pitch);
      this.emit({ type: 'on', pitch });
      return;
    }
    if (this.lastState?.editMode) {
      const { x, y } = this.pointerPosition(event);
      const noteId = this.noteAt(x, y);
      if (noteId !== null) this.onNoteTap(noteId);
    }
  };

  private handlePointerMove = (event: PointerEvent): void => {
    const previous = this.pointerPitches.get(event.pointerId);
    if (previous === undefined) return;
    const pitch = this.keyUnder(event);
    if (pitch === null || pitch === previous) return;
    this.emit({ type: 'off', pitch: previous });
    this.pointerPitches.set(event.pointerId, pitch);
    this.emit({ type: 'on', pitch });
  };

  private handlePointerEnd = (event: PointerEvent): void => {
    const pitch = this.pointerPitches.get(event.pointerId);
    if (pitch === undefined) return;
    this.pointerPitches.delete(event.pointerId);
    this.emit({ type: 'off', pitch });
  };
}
