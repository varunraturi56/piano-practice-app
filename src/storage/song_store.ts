import type { PracticeHands, Song } from '../song/song_model';

export interface SongSummary {
  id: string;
  title: string;
  durationMs: number;
  addedAt: number;
}

export interface SongSettings {
  tempoPercent: number;
  practiceHands: PracticeHands;
  loop: { startMs: number; endMs: number } | null;
}

interface StoredSong {
  id: string;
  addedAt: number;
  song: Song;
}

interface StoredSettings {
  id: string;
  settings: SongSettings;
}

const SONGS = 'songs';
const SETTINGS = 'settings';

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Songs and per-song settings, kept in the browser on this device only. */
export class SongStore {
  private database: Promise<IDBDatabase> | null = null;

  constructor(private readonly databaseName: string = 'piano-practice') {}

  async save(song: Song, now: number = Date.now()): Promise<void> {
    const store = await this.store(SONGS, 'readwrite');
    const existing = (await done(store.get(song.id))) as StoredSong | undefined;
    const record: StoredSong = { id: song.id, addedAt: existing?.addedAt ?? now, song };
    await done(store.put(record));
  }

  async list(): Promise<SongSummary[]> {
    const store = await this.store(SONGS, 'readonly');
    const records = (await done(store.getAll())) as StoredSong[];
    return records
      .map(({ id, addedAt, song }) => ({ id, title: song.title, durationMs: song.durationMs, addedAt }))
      .sort((first, second) => second.addedAt - first.addedAt);
  }

  async load(id: string): Promise<Song | null> {
    const store = await this.store(SONGS, 'readonly');
    const record = (await done(store.get(id))) as StoredSong | undefined;
    return record?.song ?? null;
  }

  async remove(id: string): Promise<void> {
    await done((await this.store(SONGS, 'readwrite')).delete(id));
    await done((await this.store(SETTINGS, 'readwrite')).delete(id));
  }

  async saveSettings(id: string, settings: SongSettings): Promise<void> {
    const record: StoredSettings = { id, settings };
    await done((await this.store(SETTINGS, 'readwrite')).put(record));
  }

  async loadSettings(id: string): Promise<SongSettings | null> {
    const store = await this.store(SETTINGS, 'readonly');
    const record = (await done(store.get(id))) as StoredSettings | undefined;
    return record?.settings ?? null;
  }

  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(SONGS, { keyPath: 'id' });
        request.result.createObjectStore(SETTINGS, { keyPath: 'id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.database;
  }

  private async store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    const database = await this.open();
    return database.transaction(name, mode).objectStore(name);
  }
}
