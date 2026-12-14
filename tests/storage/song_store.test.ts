import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { SongStore } from '../../src/storage/song_store';
import { makeSong } from '../../src/song/song_model';

const song = (title: string) =>
  makeSong(title, [{ pitch: 60, startMs: 0, durationMs: 500, velocity: 80, hand: 'right' }]);

let databaseCount = 0;
const freshStore = () => new SongStore(`test-db-${(databaseCount += 1)}`);

describe('SongStore', () => {
  it('saves songs and lists them newest first', async () => {
    const store = freshStore();
    const first = song('First');
    const second = song('Second');
    await store.save(first, 1000);
    await store.save(second, 2000);
    const list = await store.list();
    expect(list.map((entry) => entry.title)).toEqual(['Second', 'First']);
    expect(list[0]).toEqual({ id: second.id, title: 'Second', durationMs: 500, addedAt: 2000 });
  });
  it('loads a saved song with its notes', async () => {
    const store = freshStore();
    const saved = song('Keep');
    await store.save(saved, 1);
    expect(await store.load(saved.id)).toEqual(saved);
  });
  it('returns null for a missing id', async () => {
    expect(await freshStore().load('nope')).toBeNull();
  });
  it('keeps the added time when a song is saved again', async () => {
    const store = freshStore();
    const saved = song('Again');
    await store.save(saved, 1000);
    await store.save({ ...saved, title: 'Renamed' }, 9999);
    expect(await store.list()).toEqual([{ id: saved.id, title: 'Renamed', durationMs: 500, addedAt: 1000 }]);
  });
  it('removes a song and its settings', async () => {
    const store = freshStore();
    const saved = song('Gone');
    await store.save(saved, 1);
    await store.saveSettings(saved.id, { tempoPercent: 60, practiceHands: 'right', loop: null });
    await store.remove(saved.id);
    expect(await store.list()).toEqual([]);
    expect(await store.loadSettings(saved.id)).toBeNull();
  });
  it('round-trips settings', async () => {
    const store = freshStore();
    const settings = { tempoPercent: 45, practiceHands: 'left' as const, loop: { startMs: 100, endMs: 900 } };
    await store.saveSettings('abc', settings);
    expect(await store.loadSettings('abc')).toEqual(settings);
    expect(await store.loadSettings('other')).toBeNull();
  });
});
