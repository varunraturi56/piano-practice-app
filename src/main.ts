import './ui/app.css';
import type { Song } from './song/song_model';
import { SongStore } from './storage/song_store';
import { openPracticeScreen } from './ui/practice_screen';
import { openSongListScreen } from './ui/song_list_screen';
import { builtScriptName, isNewerVersion } from './update_check';

const root = document.querySelector<HTMLElement>('#app')!;
const store = new SongStore();
let closePractice: (() => void) | null = null;

function openSong(song: Song): void {
  closePractice?.();
  // A history entry, so the phone's back gesture returns to the song list instead of leaving the app.
  history.pushState({ screen: 'practice' }, '');
  closePractice = openPracticeScreen(root, song, store, () => history.back());
}

function showSongList(): void {
  closePractice?.();
  closePractice = null;
  openSongListScreen(root, store, openSong);
}

window.addEventListener('popstate', showSongList);

showSongList();

// Tablets zoom the whole page on a quick double tap or a pinch, and then the layout is stuck. Stop both.
document.addEventListener('gesturestart', (event) => event.preventDefault());
document.addEventListener('dblclick', (event) => event.preventDefault());

const RELOADED_FOR_KEY = 'piano-practice-reloaded-for';

/** An installed app can stay open for days. On the song list, load the new version when there is one. */
async function loadNewVersionIfAny(): Promise<void> {
  if (closePractice !== null || document.visibilityState !== 'visible') return;
  try {
    const response = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' });
    if (!response.ok) return;
    const page = await response.text();
    if (!isNewerVersion(page, import.meta.url)) return;
    const target = builtScriptName(page)!;
    if (window.sessionStorage.getItem(RELOADED_FOR_KEY) === target) return; // tried once already
    window.sessionStorage.setItem(RELOADED_FOR_KEY, target);
    if (closePractice === null) window.location.reload();
  } catch {
    // Offline. Keep the version that is running.
  }
}

if (import.meta.env.PROD) {
  void loadNewVersionIfAny();
  document.addEventListener('visibilitychange', () => void loadNewVersionIfAny());
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service_worker.js`).catch(() => {});
  });
}
