import type { NoteInput, NoteListener } from './note_input';

const KEY_ROW = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k'];
const FIRST_PITCH = 60;

/** Computer keys as a stand-in piano. The row A W S E D F T G Y H U J K runs from C4 up to C5. */
export class KeyInput implements NoteInput {
  private listener: NoteListener | null = null;

  private handleDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    this.emit('on', event.key);
  };

  private handleUp = (event: KeyboardEvent): void => {
    this.emit('off', event.key);
  };

  start(listener: NoteListener): void {
    this.listener = listener;
    window.addEventListener('keydown', this.handleDown);
    window.addEventListener('keyup', this.handleUp);
  }

  stop(): void {
    this.listener = null;
    window.removeEventListener('keydown', this.handleDown);
    window.removeEventListener('keyup', this.handleUp);
  }

  private emit(type: 'on' | 'off', key: string): void {
    const index = KEY_ROW.indexOf(key.toLowerCase());
    if (index >= 0 && this.listener) this.listener({ type, pitch: FIRST_PITCH + index });
  }
}
