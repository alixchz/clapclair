import { describe, expect, it } from 'vitest';
import { readHeader } from '../../src/lib/media';
import { resolveRows, workbookSheets } from '../../src/model/exports';
import { makeDevice, makeProject, makeShot } from '../../src/model/factory';
import { addDeviceEvent, launchTake } from '../../src/model/ops';
import * as R from '../../src/model/rush';
import { shotStatus } from '../../src/model/schedule';
import { computeNumbering } from '../../src/model/numbering';
import type { Device, Project, Rush } from '../../src/model/types';

const T0 = new Date(2026, 11, 19, 10, 0, 0).getTime();
const min = (n: number) => T0 + n * 60000;

/** Takes at the given minutes, all on shot 1. */
function shoot(minutes: number[], over: Partial<Device> = {}): Project {
  const p = makeProject('t');
  p.devices = [makeDevice('Cam', over)];
  p.settings.rolling = { [p.devices[0].id]: true };
  p.shots = [makeShot('1', { done: true })];
  for (const m of minutes) launchTake(p, [p.shots[0].id], min(m));
  return p;
}
const raw = (name: string, t: number, dur: number | null = 20): R.RawFile => ({ name, path: 'DCIM/' + name, size: 1000 + t % 997, mtime: t + (dur ?? 0) * 1000, dur, meta: null });
function rush(p: Project, files: R.RawFile[]): Rush {
  const r = R.makeRush(p.devices[0].id, 'DCIM', R.buildFiles(files, p.devices[0]).files);
  p.rushes.push(r);
  return r;
}
const cam = (n: number) => `C${String(n).padStart(4, '0')}.MP4`;
const row = (p: Project, r: Rush, name: string) => R.matchRush(p, r).rows.find((x) => x.file?.name === name)!;

describe('matching', () => {
  it('matches a clean card and turns the shot into Dérushé once validated', () => {
    const p = shoot([0, 3, 4, 9]);
    const r = rush(p, [0, 3, 4, 9].map((m, i) => raw(cam(i + 1), min(m) + 2000)));
    const m = R.matchRush(p, r);
    expect(m.counts).toEqual({ files: 4, ok: 0, todo: 4, check: 0 });
    expect(m.clock).toBe(2);
    const st = () => shotStatus(p.shots[0], computeNumbering(p), R.rushIndex(p).takes);
    R.validateRows(p, r.id, m.rows.slice(0, 3));
    expect(st()).toBe('done');
    R.validateRows(p, r.id, m.rows);
    expect(st()).toBe('derushed');
    // A retake shot afterwards is not derushed.
    launchTake(p, [p.shots[0].id], min(30));
    expect(st()).toBe('done');
  });

  it('finds a forgotten file by its time, and clearing it clears the shifted numbers', () => {
    const p = shoot([0, 3, 9, 14, 20]);
    const r = rush(p, [0, 3, 6, 9, 14, 20].map((m, i) => raw(cam(i + 1), min(m) + 1500, m === 6 ? 2 : 30)));
    const rows = R.matchRush(p, r).rows;
    expect(rows.map((x) => x.doubt)).toEqual([null, null, 'excess', 'follow', 'follow', 'follow']);
    expect(rows[2].hint).toBe('extra');
    R.addForgottenExtra(p, r.id, rows, rows[2]);
    const after = R.matchRush(p, r);
    expect(after.counts).toMatchObject({ ok: 1, todo: 5, check: 0 });
    expect(p.events[2]).toMatchObject({ k: 'extra' });
    expect(after.rows[2]).toMatchObject({ state: 'fixed', fix: 'extra' });
  });

  it('adds a forgotten take at its place, on several devices', () => {
    const p = shoot([0, 9]);
    const son = makeDevice('Son');
    p.devices.push(son);
    const r = rush(p, [raw(cam(1), min(0)), raw(cam(2), min(5)), raw(cam(3), min(9))]);
    const rows = R.matchRush(p, r).rows;
    const ev = R.addForgottenTake(p, r.id, rows, rows[1], [p.shots[0].id], [p.devices[0].id, son.id]);
    expect(p.events.indexOf(ev)).toBe(1);
    expect(Math.abs(ev.t - min(5))).toBeLessThan(3000);
    expect(ev.devices).toHaveLength(2);
    expect(R.matchRush(p, r).counts.check).toBe(0);
    // The sound file is still to be found: the take is not derushed yet.
    expect(R.rushIndex(p).takes.has(ev.id)).toBe(false);
  });

  it('spots a take noted by mistake, or a file lost', () => {
    const p = shoot([0, 3, 6, 9]);
    const r = rush(p, [raw(cam(1), min(0)), raw(cam(2), min(3)), raw(cam(3), min(9))]);
    let m = R.matchRush(p, r);
    const miss = m.rows.find((x) => !x.file)!;
    expect(miss.ev!.t).toBe(min(6));
    expect(miss.hint).toBe('notRolling');
    expect(row(p, r, cam(3)).doubt).toBe('follow');
    R.removeWrong(p, r.id, miss, 'notée à tort', true);
    m = R.matchRush(p, r);
    expect(m.counts.check).toBe(0);
    expect(m.rows[2]).toMatchObject({ state: 'fixed', fix: 'removed', expected: 'C0003.MP4' });

    const q = shoot([0, 3, 6, 9]);
    const r2 = rush(q, [raw(cam(1), min(0)), raw(cam(2), min(3)), raw(cam(4), min(9))]);
    const lost = R.matchRush(q, r2).rows.find((x) => !x.file)!;
    expect(lost.hint).toBe('lost');
    expect(row(q, r2, cam(4)).doubt).toBeNull();
    R.markLost(q, r2.id, lost.ev!.id);
    expect(R.matchRush(q, r2).counts.check).toBe(0);
  });

  it('flags an unexplained number once, and recalibrates everything after it', () => {
    const p = shoot([0, 3, 6, 9]);
    const r = rush(p, [raw(cam(1), min(0)), raw(cam(2), min(3)), raw(cam(41), min(6)), raw(cam(42), min(9))]);
    const rows = R.matchRush(p, r).rows;
    expect(rows.map((x) => x.doubt)).toEqual([null, null, 'number', 'follow']);
    R.recalibrate(p, r.id, rows[2]);
    expect(R.matchRush(p, r).counts).toMatchObject({ check: 0, todo: 3, ok: 1 });
  });

  it('absorbs a wrong camera clock', () => {
    const p = shoot([0, 3, 4, 9, 11]);
    const r = rush(p, [0, 3, 4, 9, 11].map((m, i) => raw(cam(i + 1), min(m) + 3398000)));
    const m = R.matchRush(p, r);
    expect(m.clock).toBe(3398);
    expect(m.counts.check).toBe(0);
  });

  it('falls back on order and numbers when the copy lost the dates', () => {
    const p = shoot([0, 3, 4, 9, 11]);
    const copy = min(100000);
    const r = rush(p, [1, 2, 3, 4, 5].map((n) => raw(cam(n), copy + n * 700, null)));
    const m = R.matchRush(p, r);
    expect(m.badTimes).toBe(true);
    expect(m.counts).toMatchObject({ todo: 5, check: 0 });
    // One file too many and nothing to place it: every unverified match is doubtful.
    const q = shoot([0, 3, 4, 9]);
    const r2 = rush(q, [1, 2, 3, 4, 5].map((n) => raw(cam(n), copy + n * 700, null)));
    expect(R.matchRush(q, r2).counts.check).toBe(5);
  });

  it('matches timestamp names in order, with loose timings', () => {
    const p = shoot([0, 2, 5, 12], { naming: 'timestamp', prefix: '', ext: '.WAV', tsFormat: 'AAMMJJ_HHMMSS', clockOffset: 10 });
    const r = rush(p, ['261219_100014.WAV', '261219_100157.WAV', '261219_100409.WAV', '261219_100521.WAV', '261219_101215.WAV'].map((n) => raw(n, min(99999), null)));
    const m = R.matchRush(p, r);
    expect(m.source).toBe('name');
    expect(m.rows.map((x) => x.doubt)).toEqual([null, null, 'excess', null, null]);
    expect(m.rows[0].gap).toBe(4 - (m.clock! - 10));
  });

  it('expects only the day found in the folder, and skips known files', () => {
    const p = shoot([0, 3]);
    launchTake(p, [p.shots[0].id], min(1440));
    launchTake(p, [p.shots[0].id], min(1445));
    const r = rush(p, [raw(cam(1), min(0)), raw(cam(2), min(3))]);
    let m = R.matchRush(p, r);
    expect(m.segments.map((s) => s.on)).toEqual([true, false]);
    expect(m.counts).toMatchObject({ todo: 2, check: 0 });
    R.validateRows(p, r.id, m.rows);
    // Same card copied again the next evening.
    const all = R.buildFiles([raw(cam(1), min(0)), raw(cam(2), min(3)), raw(cam(3), min(1440)), raw(cam(4), min(1445))], p.devices[0]).files;
    const { fresh, known } = R.splitKnown(p, p.devices[0].id, all);
    expect(known).toBe(2);
    const r2 = R.makeRush(p.devices[0].id, 'DCIM', fresh);
    p.rushes.push(r2);
    m = R.matchRush(p, r2);
    expect(m.counts).toMatchObject({ files: 2, todo: 2, check: 0 });
  });

  it('distrusts a failed Recalage only when nothing confirms the match', () => {
    const p = shoot([0, 3]);
    addDeviceEvent(p, 'check', p.devices[0].id, 5, min(4));
    const ok = rush(p, [raw(cam(1), min(0)), raw(cam(2), min(3))]);
    expect(R.matchRush(p, ok).counts.check).toBe(0);
    p.rushes = [];
    const blind = rush(p, [raw(cam(1), 0, null), raw(cam(2), 0, null)]);
    expect(R.matchRush(p, blind).rows.map((x) => x.doubt)).toEqual(['check', 'check']);
  });

  it('joins a split recording to its take', () => {
    const p = shoot([0, 60]);
    const r = rush(p, [raw(cam(1), min(0), 1740), raw(cam(2), min(29), 900), raw(cam(3), min(60))]);
    const rows = R.matchRush(p, r).rows;
    expect(rows[1].doubt).toBe('excess');
    R.markPart(p, r.id, rows, rows[1]);
    const m = R.matchRush(p, r);
    expect(m.counts.check).toBe(0);
    R.validateRows(p, r.id, m.rows.filter((x) => x.state === 'todo'));
    expect(resolveRows(p).slice(1).map((x) => [x[0], x[4]])).toEqual([[cam(1), '1'], [cam(2), '1'], [cam(3), '2']]);
  });
});

describe('a device ticked by mistake, others forgotten', () => {
  const day = (h: number, m: number, s: number) => new Date(2026, 11, 19, h, m, s).getTime();
  // Real case: the names carry the time in another format than the device's, the
  // file dates are an hour off, and unrelated takes happen to have the same rhythm.
  const setup = () => {
    const p = makeProject('t');
    const cam = makeDevice('Cam');
    const top = makeDevice('Zénithale', { naming: 'timestamp', prefix: '', ext: '.MP4', tsFormat: 'JJMMAA_HHMMSS' });
    p.devices = [top, cam];
    p.shots = [makeShot('4'), makeShot('10.9')];
    const take = (shot: number, t: number, ...devs: Device[]) => {
      p.settings.rolling = Object.fromEntries(p.devices.map((d) => [d.id, devs.includes(d)]));
      return launchTake(p, [p.shots[shot].id], t);
    };
    take(0, day(16, 47, 4), cam);
    take(0, day(16, 49, 5), cam, top);
    take(1, day(17, 25, 57), cam, top);
    take(1, day(17, 27, 16), cam, top);
    take(1, day(17, 28, 18), cam, top);
    const f = (h: number, m: number, s: number, dur: number, n: string): R.RawFile => ({ ...raw(`VID_20261219_${h}${m < 10 ? '0' + m : m}${s < 10 ? '0' + s : s}_00_${n}.mp4`, day(h + 1, m, s), dur) });
    const r = rush(p, [f(16, 46, 37, 23, '049'), f(16, 47, 8, 37, '050'), f(16, 48, 6, 9, '051'), f(16, 52, 16, 91, '052')]);
    return { p, r, top };
  };

  it('trusts the time in the names and never slides towards unrelated takes', () => {
    const { p, r } = setup();
    const m = R.matchRush(p, r);
    expect(m.source).toBe('name');
    expect(m.clock).toBe(0);
    const files = m.rows.filter((x) => x.file);
    expect(files.map((x) => new Date(x.t!).toLocaleTimeString('fr-FR'))).toEqual(['16:46:37', '16:47:08', '16:48:06', '16:52:16']);
    // Nothing is taken for granted: every one of them is left to the user.
    expect(files.every((x) => x.state === 'check')).toBe(true);
    // In time order, takes without a file included.
    const ts = m.rows.map((x) => x.t!);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    r.byOrder = false;
    const late = R.matchRush(p, r).rows.filter((x) => !x.file && x.t! > day(17, 0, 0));
    expect(late).toHaveLength(3);
    expect(late.every((x) => x.hint === 'noFile')).toBe(true);
    // The take noted on the other camera at the same moment is suggested.
    expect(m.rows.find((x) => x.file?.name.includes('164708'))!.suggest).toBe(p.events[0].id);
  });

  it('offers what is left in recording order, to be confirmed', () => {
    const { p, r } = setup();
    const rows = R.matchRush(p, r).rows;
    const hour = (t?: number) => (t ? new Date(t).toLocaleTimeString('fr-FR') : '');
    expect(rows.filter((x) => x.file).map((x) => [x.file!.name.slice(13, 19), x.doubt, hour(x.ev?.t)])).toEqual([
      ['164637', 'excess', ''],
      // Goes with the take of the other camera instead.
      ['164708', 'excess', ''],
      // A minute apart: closer than any guess by order.
      ['164806', 'time', '16:49:05'],
      ['165216', 'order', '17:25:57'],
    ]);
    expect(rows.every((x) => x.state === 'check')).toBe(true);
    // Rejecting one as forgotten puts it at its own time, not next to the wrong take.
    const ev = R.addForgottenTake(p, r.id, rows, rows.find((x) => x.doubt === 'order')!, [p.shots[0].id], [r.deviceId]);
    expect(hour(ev.t)).toBe('16:52:16');
    R.confirmOrder(p, r.id, R.matchRush(p, r).rows.filter((x) => x.doubt === 'order'));
    expect(R.matchRush(p, r).rows.filter((x) => x.doubt === 'order' && x.state === 'check')).toHaveLength(0);
  });

  it('never drops a perfect match at the edge of a small folder', () => {
    const p = shoot([0, 40, 43, 90]);
    const r = rush(p, [raw(cam(1), min(0)), raw(cam(2), min(10)), raw(cam(3), min(14)), raw(cam(4), min(90))]);
    const rows = R.matchRush(p, r).rows;
    expect(rows.map((x) => x.doubt)).toEqual([null, 'order', 'order', null]);
  });

  it('keeps numbers right when pairs offered by order are confirmed', () => {
    const p = shoot([0, 40, 43, 90, 95]);
    const r = rush(p, [raw(cam(1), min(0)), raw(cam(5), min(10)), raw(cam(6), min(14)), raw(cam(7), min(90)), raw(cam(8), min(95))]);
    const pairs = R.matchRush(p, r).rows.filter((x) => x.doubt === 'order');
    expect(pairs).toHaveLength(2);
    R.confirmOrder(p, r.id, pairs);
    expect(R.matchRush(p, r).counts.check).toBe(0);
    expect(p.events.filter((e) => e.k === 'set')).toHaveLength(1);
  });

  it('starts over from wrong corrections', () => {
    const { p, r, top } = setup();
    const before = JSON.stringify(p.events);
    let rows = R.matchRush(p, r).rows;
    const x = rows.find((y) => y.doubt === 'excess')!;
    R.addForgottenTake(p, r.id, rows, x, [p.shots[0].id], [top.id]);
    rows = R.matchRush(p, r).rows;
    const [a, b] = rows.filter((y) => y.doubt === 'missing');
    R.removeWrong(p, r.id, a, 'n’a pas tourné', false);
    R.removeWrong(p, r.id, b, 'à tort', true);
    rows = R.matchRush(p, r).rows;
    R.attachToTake(p, r.id, rows.find((y) => y.suggest)!.file!.id, p.events[0].id);
    expect(JSON.stringify(p.events)).not.toBe(before);
    R.restartRush(p, r.id);
    expect(JSON.stringify(p.events)).toBe(before);
    expect(r.links).toEqual({});
  });

  it('accepts a clock off by whole hours', () => {
    const p = shoot([0, 7, 9]);
    const r = rush(p, [0, 7, 9].map((m, i) => raw(cam(i + 1), min(m + 60) + 2000)));
    const m = R.matchRush(p, r);
    expect(m.source).toBe('mtime');
    expect(m.counts).toMatchObject({ todo: 3, check: 0 });
  });
});

describe('files', () => {
  it('groups tracks and leaves sidecars out', () => {
    const f = (path: string): R.RawFile => ({ name: path.split('/').pop()!, path, size: 1, mtime: 1, dur: null, meta: null });
    const { files, other } = R.buildFiles([f('F1/ZOOM0001_Tr1.WAV'), f('F1/ZOOM0001_Tr2.WAV'), f('F1/ZOOM0001.hprj'), f('F2/ZOOM0002_LR.WAV'), f('._ZOOM0002_LR.WAV')], { ext: '.WAV' });
    expect(files.map((x) => [x.name, ...x.also])).toEqual([['ZOOM0001_Tr1.WAV', 'ZOOM0001_Tr2.WAV'], ['ZOOM0002_LR.WAV']]);
    expect(other).toBe(2);
    expect(R.fileNumber({ prefix: 'ZOOM' }, 'ZOOM0012_Tr1.WAV')).toBe(12);
    expect(R.fileNumber({ prefix: 'C' }, 'MVI_0034.MOV')).toBe(34);
  });

  it('reads date and duration from headers only', async () => {
    const mp4 = new DataView(new ArrayBuffer(8 + 5000 + 8 + 40));
    const put = (at: number, s: string) => [...s].forEach((c, i) => mp4.setUint8(at + i, c.charCodeAt(0)));
    mp4.setUint32(0, 5008);
    put(4, 'mdat');
    mp4.setUint32(5008, 48);
    put(5012, 'moov');
    mp4.setUint32(5016, 40);
    put(5020, 'mvhd');
    const secs = Math.floor(Date.UTC(2026, 11, 19, 9) / 1000);
    mp4.setUint32(5028, secs + 2082844800);
    mp4.setUint32(5036, 1000);
    mp4.setUint32(5040, 12500);
    expect(await readHeader(new Blob([mp4.buffer]))).toEqual({ dur: 12.5, meta: secs * 1000 });

    const wav = new DataView(new ArrayBuffer(12 + 8 + 602 + 8 + 16 + 8 + 96000));
    const w = (at: number, s: string) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
    w(0, 'RIFF');
    w(8, 'WAVEbext');
    wav.setUint32(16, 602, true);
    w(20 + 320, '2026-12-1912:40:13');
    w(622, 'fmt ');
    wav.setUint32(626, 16, true);
    wav.setUint32(638, 48000, true);
    w(646, 'data');
    wav.setUint32(650, 96000, true);
    expect(await readHeader(new Blob([wav.buffer]))).toEqual({ dur: 2, meta: new Date(2026, 11, 19, 12, 40, 13).getTime() });
    expect(await readHeader(new Blob(['x']))).toEqual({ dur: null, meta: null });
  });
});

it('exports the real file names', () => {
  const p = shoot([0, 3]);
  const r = rush(p, [raw('MVI_0001.MP4', min(0)), raw('MVI_0002.MP4', min(3))]);
  expect(resolveRows(p)[1][0]).toBe('C0001.MP4');
  R.validateRows(p, r.id, R.matchRush(p, r).rows);
  expect(resolveRows(p)[1][0]).toBe('MVI_0001.MP4');
  const sheets = workbookSheets(p);
  const j = sheets.find((s) => s.name === 'Journal')!;
  expect(j.rows[1][j.rows[0].indexOf('Fichier réel')]).toBe('MVI_0001.MP4');
  expect(sheets.find((s) => s.name === 'Dérushage')!.rows[1].slice(2, 6)).toEqual(['MVI_0001.MP4', 'C0001.MP4', '1', 1]);
});
