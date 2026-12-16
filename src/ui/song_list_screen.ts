import { makeDemoSong } from '../song/demo_song';
import { defaultTracks, listTracks, loadMidi, type TrackInfo } from '../song/midi_loader';
import { loadMusicXml, unzipMxl } from '../song/musicxml_loader';
import { SongLoadError, type Song } from '../song/song_model';
import type { SongStore } from '../storage/song_store';

const TEMPLATE = `
  <h1>Piano Practice</h1>
  <p class="lead">Pick a song, then play along. The song waits for you.</p>
  <div class="library-actions">
    <button class="primary" data-role="add">Add a song</button>
    <button data-role="demo">Try the demo</button>
    <a class="link-button" href="connection-test.html">Connection test</a>
  </div>
  <input type="file" data-role="file" accept=".mid,.midi,.musicxml,.xml,.mxl" hidden />
  <div class="message" data-role="message" role="alert"></div>
  <div data-role="picker"></div>
  <ul class="song-list" data-role="list"></ul>
  <p class="empty" data-role="empty" hidden>No songs yet. Add a MIDI or MusicXML file, or try the demo.</p>
  <p class="credit">Sounds: FluidR3 GM by Frank Wen, CC BY 3.0</p>
  <p class="credit">Version ${__APP_VERSION__}</p>
`;

function formatDuration(durationMs: number): string {
  const seconds = Math.round(durationMs / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function titleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Untitled song';
}

/** Lets the user choose which track is which hand. Resolves to null if they cancel. */
function pickTracks(container: HTMLElement, tracks: TrackInfo[]): Promise<{ rightTrack: number; leftTrack: number | null } | null> {
  return new Promise((resolve) => {
    const defaults = defaultTracks(tracks);
    const options = tracks
      .map((track) => `<option value="${track.index}">${track.isDrums ? 'Drums: ' : ''}${escapeHtml(track.name)} (${track.noteCount} notes)</option>`)
      .join('');
    container.innerHTML = `
      <div class="picker">
        <strong>This file has several tracks. Which one is each hand?</strong>
        <label>Right hand<select data-role="right">${options}</select></label>
        <label>Left hand<select data-role="left"><option value="">None, split one track by pitch</option>${options}</select></label>
        <div class="row"><button class="primary" data-role="ok">Open song</button><button data-role="cancel">Cancel</button></div>
      </div>`;
    const right = container.querySelector<HTMLSelectElement>('[data-role="right"]')!;
    const left = container.querySelector<HTMLSelectElement>('[data-role="left"]')!;
    right.value = String(defaults.rightTrack);
    left.value = defaults.leftTrack === null ? '' : String(defaults.leftTrack);
    const finish = (result: { rightTrack: number; leftTrack: number | null } | null): void => {
      container.innerHTML = '';
      resolve(result);
    };
    container.querySelector('[data-role="ok"]')!.addEventListener('click', () =>
      finish({ rightTrack: Number(right.value), leftTrack: left.value === '' ? null : Number(left.value) }),
    );
    container.querySelector('[data-role="cancel"]')!.addEventListener('click', () => finish(null));
  });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** Shows the song list. Calls onOpen with the chosen song. */
export function openSongListScreen(root: HTMLElement, store: SongStore, onOpen: (song: Song) => void): void {
  const screen = document.createElement('main');
  screen.className = 'library';
  screen.innerHTML = TEMPLATE;
  root.replaceChildren(screen);

  const find = <T extends HTMLElement>(role: string): T => screen.querySelector<T>(`[data-role="${role}"]`)!;
  const fileInput = find<HTMLInputElement>('file');
  const message = find('message');
  const picker = find('picker');
  const list = find('list');
  const empty = find('empty');

  async function refresh(): Promise<void> {
    let songs: Awaited<ReturnType<SongStore['list']>> = [];
    try {
      songs = await store.list();
    } catch {
      message.textContent = 'Saved songs could not be read on this device.';
    }
    list.replaceChildren();
    empty.hidden = songs.length > 0;
    for (const summary of songs) {
      const item = document.createElement('li');
      const open = document.createElement('button');
      open.className = 'song-open';
      const name = document.createElement('strong');
      name.textContent = summary.title;
      const length = document.createElement('span');
      length.textContent = formatDuration(summary.durationMs);
      open.append(name, length);
      open.addEventListener('click', async () => {
        const song = await store.load(summary.id);
        if (song) onOpen(song);
      });
      const remove = document.createElement('button');
      remove.className = 'song-delete';
      remove.textContent = 'Delete';
      remove.setAttribute('aria-label', `Delete ${summary.title}`);
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Delete "${summary.title}" from this device?`)) return;
        await store.remove(summary.id);
        await refresh();
      });
      item.append(open, remove);
      list.append(item);
    }
  }

  async function readFile(file: File): Promise<Song | null> {
    const title = titleFromFileName(file.name);
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const bytes = await file.arrayBuffer();
    if (extension === 'mxl') return loadMusicXml(unzipMxl(bytes), title);
    if (extension === 'musicxml' || extension === 'xml') return loadMusicXml(new TextDecoder().decode(bytes), title);
    const tracks = listTracks(bytes);
    const playable = tracks.filter((track) => !track.isDrums);
    const choice = playable.length > 2 ? await pickTracks(picker, tracks) : defaultTracks(tracks);
    if (!choice) return null;
    return loadMidi(bytes, title, choice.rightTrack, choice.leftTrack);
  }

  async function saveAndOpen(song: Song): Promise<void> {
    try {
      await store.save(song);
    } catch {
      // The song still opens. It just will not be in the list next time.
    }
    onOpen(song);
  }

  find('add').addEventListener('click', () => fileInput.click());
  find('demo').addEventListener('click', () => void saveAndOpen(makeDemoSong()));
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    message.textContent = '';
    try {
      const song = await readFile(file);
      if (song) await saveAndOpen(song);
    } catch (error) {
      message.textContent = error instanceof SongLoadError ? error.message : 'This file could not be opened.';
    }
  });

  void refresh();
}
