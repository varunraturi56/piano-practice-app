import './ui/app.css';
import { SongStore } from './storage/song_store';
import { openPracticeScreen } from './ui/practice_screen';
import { openSongListScreen } from './ui/song_list_screen';

const root = document.querySelector<HTMLElement>('#app')!;
const store = new SongStore();
let closePractice: (() => void) | null = null;

function showSongList(): void {
  closePractice?.();
  closePractice = null;
  openSongListScreen(root, store, (song) => {
    closePractice = openPracticeScreen(root, song, store, showSongList);
  });
}

showSongList();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service_worker.js`).catch(() => {});
  });
}
