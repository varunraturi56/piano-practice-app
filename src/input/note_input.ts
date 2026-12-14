export interface NoteEvent {
  type: 'on' | 'off';
  pitch: number;
}

export type NoteListener = (event: NoteEvent) => void;

export interface NoteInput {
  start(listener: NoteListener): void;
  stop(): void;
}

/** Merges several inputs (piano, touch, computer keys) into one stream. */
export class InputHub implements NoteInput {
  private inputs: NoteInput[] = [];
  private listener: NoteListener | null = null;

  add(input: NoteInput): void {
    this.inputs.push(input);
    if (this.listener) input.start(this.listener);
  }

  start(listener: NoteListener): void {
    this.listener = listener;
    for (const input of this.inputs) input.start(listener);
  }

  stop(): void {
    this.listener = null;
    for (const input of this.inputs) input.stop();
  }
}
