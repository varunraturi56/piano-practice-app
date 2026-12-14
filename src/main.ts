import './ui/app.css';
import type { Song } from './song/song_model';
import { SongStore } from './storage/song_store';
import { openPracticeScreen } from './ui/practice_screen';
import { openSongListScreen } from './ui/song_list_screen';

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

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service_worker.js`).catch(() => {});
  });
}
