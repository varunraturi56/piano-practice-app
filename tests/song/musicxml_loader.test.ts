// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { loadMusicXml, unzipMxl } from '../../src/song/musicxml_loader';
import { SongLoadError } from '../../src/song/song_model';

const pitch = (step: string, octave: number, alter = 0) =>
  `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
const noteXml = (inner: string, duration = 1, extra = '') => `<note>${extra}${inner}<duration>${duration}</duration></note>`;
const score = (parts: string[], header = '<attributes><divisions>1</divisions></attributes>') =>
  `<?xml version="1.0"?><score-partwise>${parts
    .map((body, index) => `<part id="P${index + 1}"><measure number="1">${index === 0 ? header : '<attributes><divisions>1</divisions></attributes>'}${body}</measure></part>`)
    .join('')}</score-partwise>`;

describe('loadMusicXml', () => {
  it('reads staff 1 as right hand and staff 2 as left', () => {
    const xml = score([
      noteXml(`${pitch('C', 5)}`, 1, '') .replace('</note>', '<staff>1</staff></note>') +
      '<backup><duration>1</duration></backup>' +
      noteXml(`${pitch('C', 3)}`).replace('</note>', '<staff>2</staff></note>'),
    ]);
    const song = loadMusicXml(xml, 'Staves');
    expect(song.notes.map((note) => [note.pitch, note.hand, note.startMs])).toEqual([[48, 'left', 0], [72, 'right', 0]]);
  });
  it('reads the first of two parts as the right hand when there are no staves', () => {
    const song = loadMusicXml(score([noteXml(pitch('E', 4)), noteXml(pitch('C', 3))]), 'Parts');
    expect(song.notes.map((note) => [note.pitch, note.hand])).toEqual([[48, 'left'], [64, 'right']]);
  });
  it('uses 120 bpm by default and honours a tempo mark', () => {
    const body = noteXml(pitch('C', 4)) + noteXml(pitch('D', 4));
    expect(loadMusicXml(score([body, noteXml(pitch('C', 3))]), 'Default').notes.find((note) => note.pitch === 62)!.startMs).toBeCloseTo(500);
    const slow = score([`<direction><sound tempo="60"/></direction>${body}`, noteXml(pitch('C', 3))]);
    expect(loadMusicXml(slow, 'Slow').notes.find((note) => note.pitch === 62)!.startMs).toBeCloseTo(1000);
  });
  it('starts chord notes together', () => {
    const body = noteXml(pitch('C', 4)) + noteXml(pitch('E', 4), 1, '<chord/>') + noteXml(pitch('G', 4));
    const song = loadMusicXml(score([body, noteXml(pitch('C', 3))]), 'Chord');
    const starts = Object.fromEntries(song.notes.map((note) => [note.pitch, note.startMs]));
    expect(starts[60]).toBe(0);
    expect(starts[64]).toBe(0);
    expect(starts[67]).toBeCloseTo(500);
  });
  it('joins tied notes into one', () => {
    const body =
      noteXml(pitch('C', 4), 1).replace('</note>', '<tie type="start"/></note>') +
      noteXml(pitch('C', 4), 1).replace('</note>', '<tie type="stop"/></note>') +
      noteXml(pitch('D', 4));
    const song = loadMusicXml(score([body, noteXml(pitch('C', 3))]), 'Tie');
    const right = song.notes.filter((note) => note.hand === 'right');
    expect(right).toHaveLength(2);
    expect(right[0].durationMs).toBeCloseTo(1000);
    expect(right[1].startMs).toBeCloseTo(1000);
  });
  it('moves time for rests and forward, and skips grace notes', () => {
    const body =
      '<note><rest/><duration>1</duration></note>' +
      `<note><grace/>${pitch('B', 3)}</note>` +
      noteXml(pitch('C', 4)) +
      '<forward><duration>2</duration></forward>' +
      noteXml(pitch('D', 4));
    const song = loadMusicXml(score([body, noteXml(pitch('C', 3))]), 'Rests');
    const right = song.notes.filter((note) => note.hand === 'right');
    expect(right.map((note) => note.pitch)).toEqual([60, 62]);
    expect(right[0].startMs).toBeCloseTo(500);
    expect(right[1].startMs).toBeCloseTo(2000);
  });
  it('applies sharps and flats', () => {
    const song = loadMusicXml(score([noteXml(pitch('F', 4, 1)) + noteXml(pitch('B', 4, -1)), noteXml(pitch('C', 3))]), 'Alter');
    expect(song.notes.filter((note) => note.hand === 'right').map((note) => note.pitch)).toEqual([66, 70]);
  });
  it('continues time across measures', () => {
    const xml = `<score-partwise><part id="P1">
      <measure number="1"><attributes><divisions>2</divisions></attributes>${noteXml(pitch('C', 5), 4)}</measure>
      <measure number="2">${noteXml(pitch('D', 5), 4)}</measure></part>
      <part id="P2"><measure number="1"><attributes><divisions>1</divisions></attributes>${noteXml(pitch('C', 3), 2)}</measure></part></score-partwise>`;
    const song = loadMusicXml(xml, 'Measures');
    expect(song.notes.find((note) => note.pitch === 74)!.startMs).toBeCloseTo(1000);
  });
  it('splits a single staff by pitch', () => {
    const song = loadMusicXml(score([noteXml(pitch('C', 3)) + noteXml(pitch('C', 5))]), 'Single');
    expect(song.notes.map((note) => note.hand)).toEqual(['left', 'right']);
  });
  it('throws a plain error for input that is not MusicXML', () => {
    expect(() => loadMusicXml('this is not xml', 'Bad')).toThrow(SongLoadError);
    expect(() => loadMusicXml('<html><body/></html>', 'Bad')).toThrow(SongLoadError);
    expect(() => loadMusicXml(score(['<note><rest/><duration>1</duration></note>']), 'Empty')).toThrow('This file has no notes.');
  });
});

describe('unzipMxl', () => {
  const inner = score([noteXml(pitch('C', 4))]);
  const toBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  it('finds the score through the container file', () => {
    const zipped = zipSync({
      'META-INF/container.xml': strToU8('<container><rootfiles><rootfile full-path="music/score.xml"/></rootfiles></container>'),
      'music/score.xml': strToU8(inner),
    });
    expect(unzipMxl(toBuffer(zipped))).toBe(inner);
  });
  it('falls back to the first XML file', () => {
    expect(unzipMxl(toBuffer(zipSync({ 'song.musicxml': strToU8(inner) })))).toBe(inner);
  });
  it('throws a plain error for a file that is not a zip', () => {
    expect(() => unzipMxl(new Uint8Array([1, 2, 3]).buffer)).toThrow(SongLoadError);
  });
});
