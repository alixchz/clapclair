import { uid } from './factory';
import { computeNumbering, type Numbering } from './numbering';
import type { Device, ExtraEvent, LogEvent, Project, Rush, RushFile, RushFix, TakeEvent } from './types';

/**
 * Dérushage: match the files found on a card with what the log expects.
 *
 * Files and log entries are both in recording order, so matching them is a
 * sequence alignment: each file faces an entry, or is in excess, or an entry
 * has no file. Times and file numbers decide where the gaps go. Only the
 * user's decisions are stored (Rush.links); everything else is recomputed,
 * so that correcting the log clears the doubts it caused.
 */

export type FileEvent = TakeEvent | ExtraEvent;

const usesDevice = (e: LogEvent, id: string): e is FileEvent => (e.k === 'take' ? e.devices.includes(id) : e.k === 'extra' && e.device === id);

/* ---------- Building the file list ---------- */

const MEDIA = /\.(mp4|mov|m4v|mxf|mts|m2ts|avi|mkv|braw|r3d|crm|insv|3gp|webm|wav|bwf|mp3|m4a|aac|flac|aif|aiff|ogg)$/i;
export const isMedia = (name: string) => MEDIA.test(name) && !name.startsWith('.');

/** "ZOOM0001_Tr1.WAV" and "ZOOM0001_LR.WAV" are tracks of one recording. */
const TRACK = /[_-](?:tr[_-]?\d+(?:[_-]\d+)?|lr|ms|xy|mic[a-z\d]*|bak|mix|[lr])$/i;
const stem = (name: string) => name.replace(/\.[^.]+$/, '');
const dirOf = (path: string) => path.split('/').slice(0, -1).join('/');

export type RawFile = Omit<RushFile, 'id' | 'also'>;

/**
 * Keep the files the device can have recorded and group the tracks of a same
 * recording. `other` counts the files left out (thumbnails, proxies...).
 */
export function buildFiles(raw: RawFile[], d: Pick<Device, 'ext'>): { files: RushFile[]; other: number } {
  const media = raw.filter((f) => isMedia(f.name));
  const ext = d.ext.toLowerCase();
  const same = ext ? media.filter((f) => f.name.toLowerCase().endsWith(ext)) : [];
  const kept = same.length ? same : media;
  const groups = new Map<string, RawFile[]>();
  for (const f of kept) {
    const s = stem(f.name);
    // Tracks can sit in one folder per recording: the name alone is the key then.
    const k = TRACK.test(s) ? 'tr:' + s.replace(TRACK, '').toLowerCase() : 'f:' + dirOf(f.path) + '/' + s.toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  // A mix named after the recording joins its tracks.
  for (const [k, g] of [...groups]) {
    if (!k.startsWith('f:')) continue;
    const tr = 'tr:' + stem(g[0].name).toLowerCase();
    if (groups.has(tr)) {
      groups.set(tr, [...g, ...groups.get(tr)!]);
      groups.delete(k);
    }
  }
  const files = [...groups.values()].map((g, i): RushFile => {
    const [a, ...rest] = g;
    return { ...a, id: 'f' + (i + 1), also: rest.map((x) => x.name) };
  });
  return { files, other: raw.length - kept.length };
}

/** Files already present in another rush of the device (card not formatted between two copies). */
export function splitKnown(p: Pick<Project, 'rushes'>, deviceId: string, files: RushFile[]): { fresh: RushFile[]; known: number } {
  const seen = new Set(p.rushes.filter((r) => r.deviceId === deviceId).flatMap((r) => r.files.map((f) => f.name + '|' + f.size)));
  const fresh = files.filter((f) => !seen.has(f.name + '|' + f.size));
  return { fresh, known: files.length - fresh.length };
}

export function makeRush(deviceId: string, folder: string, files: RushFile[], now = Date.now()): Rush {
  return { id: uid(), deviceId, folder, createdAt: now, savedAt: null, files, links: {}, lost: [], removed: [], scope: null };
}

/* ---------- Reading names ---------- */

/** File number, as counted by the device. */
export function fileNumber(d: Pick<Device, 'prefix'>, name: string): number | null {
  let s = stem(name).replace(TRACK, '');
  if (d.prefix && s.toLowerCase().startsWith(d.prefix.toLowerCase())) s = s.slice(d.prefix.length);
  const m = s.match(/^\d+/) ?? s.match(/\d+(?=\D*$)/);
  return m ? Number(m[0]) : null;
}

const TOK = /AAAA|YYYY|AA|YY|JJ|DD|HH|MM|mm|SS|ss/g;

/**
 * Date and time found in a name whatever the format set for the device:
 * VID_20261219_164637_00_049, 2026-12-19 16.46.37, 191226_164637...
 */
function commonStamp(s: string, near: number, offset: number): number | null {
  const at = (y: string, mo: string, da: string, h: string, mi: string, se: string) => {
    const x = new Date(+y < 100 ? 2000 + +y : +y, +mo - 1, +da, +h, +mi, +se);
    return x.getMonth() === +mo - 1 && x.getDate() === +da && +h < 24 && +mi < 60 && +se < 60 ? x.getTime() - (Number(offset) || 0) * 1000 : null;
  };
  const long = /(?<!\d)(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)[-_ .T]*(\d\d)[-_.:h]?(\d\d)[-_.:m]?(\d\d)(?!\d)/i.exec(s);
  if (long) return at(long[1], long[2], long[3], long[4], long[5], long[6]);
  const short = /(?<!\d)(\d\d)(\d\d)(\d\d)[-_ .T](\d\d)(\d\d)(\d\d)(?!\d)/i.exec(s);
  if (!short) return null;
  const [, a, b, c, h, mi, se] = short;
  // Day first or year first: whichever falls closest to the date of the file.
  const both = [at(c, b, a, h, mi, se), at(a, b, c, h, mi, se)].filter((x): x is number => x !== null);
  return both.sort((x, y) => Math.abs(x - near) - Math.abs(y - near))[0] ?? null;
}

/** Time in the name: with the device's own format, or any usual one for a device that counts. */
const nameTime = (d: Device, f: RushFile) =>
  d.naming === 'timestamp' ? parseTimestampName(d, f.name, f.meta ?? f.mtime) : commonStamp(stem(f.name), f.meta ?? f.mtime, d.clockOffset);

/** Start time written in a file name, in real time (clock offset removed), or null. */
export function parseTimestampName(d: Pick<Device, 'prefix' | 'tsFormat' | 'clockOffset'>, name: string, fallback: number): number | null {
  const fmt = d.tsFormat || 'JJMMAA_HHMMSS';
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts: string[] = [];
  let re = '';
  let last = 0;
  let prev = '';
  for (const m of fmt.matchAll(TOK)) {
    re += esc(fmt.slice(last, m.index)) + (m[0].length === 4 ? '(\\d{4})' : '(\\d{2})');
    last = m.index + m[0].length;
    const t = m[0];
    parts.push(/^(AAAA|YYYY)$/.test(t) ? 'Y' : /^(AA|YY)$/.test(t) ? 'y' : /^(JJ|DD)$/.test(t) ? 'D' : t === 'HH' ? 'h' : t === 'mm' || (t === 'MM' && prev === 'HH') ? 'm' : t === 'MM' ? 'M' : 's');
    prev = t;
  }
  re += esc(fmt.slice(last));
  const s = stem(name);
  if (!parts.length) return commonStamp(s, fallback, d.clockOffset);
  const m = new RegExp('^' + esc(d.prefix) + re, 'i').exec(s) ?? new RegExp('(?<!\\d)' + re + '(?!\\d)', 'i').exec(s);
  if (!m) return commonStamp(s, fallback, d.clockOffset);
  const base = new Date(fallback);
  const v: Record<string, number> = { Y: base.getFullYear(), M: base.getMonth() + 1, D: base.getDate(), h: 0, m: 0, s: 0 };
  parts.forEach((k, i) => {
    const n = Number(m[i + 1]);
    if (k === 'y') v.Y = 2000 + n;
    else v[k] = n;
  });
  if (v.M < 1 || v.M > 12 || v.D < 1 || v.D > 31 || v.h > 23 || v.m > 59 || v.s > 59) return null;
  return new Date(v.Y, v.M - 1, v.D, v.h, v.m, v.s).getTime() - (Number(d.clockOffset) || 0) * 1000;
}

/** Recording order: by time when it agrees with the names, else by path. */
export function orderFiles(files: RushFile[], d: Device): RushFile[] {
  const byName = [...files].sort((a, b) => a.path.localeCompare(b.path, 'fr', { numeric: true, sensitivity: 'base' }));
  if (files.every((f) => nameTime(d, f) !== null)) return byName.sort((a, b) => nameTime(d, a)! - nameTime(d, b)!);
  const time = (f: RushFile) => f.meta ?? f.mtime;
  let agree = 0;
  let pairs = 0;
  for (let i = 1; i < byName.length; i++) {
    if (dirOf(byName[i].path) !== dirOf(byName[i - 1].path)) continue;
    pairs++;
    if (time(byName[i]) > time(byName[i - 1])) agree++;
  }
  return pairs && agree / pairs >= 0.9 ? byName.sort((a, b) => time(a) - time(b)) : byName;
}

/* ---------- What the log expects ---------- */

export interface RushSegment {
  /** Card number and local date. */
  key: string;
  card: number;
  t: number;
  events: FileEvent[];
}

const dayKey = (t: number) => {
  const x = new Date(t);
  return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;
};

/** Expected files of a device, split by card and by day: a copy holds whole segments. */
export function rushSegments(p: Pick<Project, 'events'>, N: Numbering, deviceId: string): RushSegment[] {
  const out: RushSegment[] = [];
  for (const e of p.events) {
    if (!usesDevice(e, deviceId)) continue;
    const card = N.files[e.id]?.[deviceId]?.card ?? 1;
    const key = `${card}|${dayKey(e.t)}`;
    let s = out.find((x) => x.key === key);
    if (!s) out.push((s = { key, card, t: e.t, events: [] }));
    s.events.push(e);
  }
  return out;
}

/* ---------- Alignment ---------- */

export type TimeSource = 'name' | 'meta' | 'metaEnd' | 'mtime';

interface Alignment {
  /** ev index per file, -1 when in excess. */
  to: number[];
  cost: number;
}

const SKIP = 1.5;
/** Same, before the first file or after the last, for an entry of another day: it may be on another card. */
const EDGE = 0.3;
const timeCost = (ms: number) => Math.min(5, 0.5 * Math.log2(1 + Math.abs(ms) / 5000));

function align(nf: number, ne: number, cost: (i: number, j: number) => number, skipF: (i: number) => number, skipE: (j: number) => number, edgeE: (j: number) => number): Alignment {
  const w = ne + 1;
  const D = new Float64Array((nf + 1) * w);
  const B = new Uint8Array((nf + 1) * w);
  for (let i = 0; i <= nf; i++) {
    for (let j = 0; j <= ne; j++) {
      if (!i && !j) continue;
      let best = Infinity;
      let b = 0;
      if (i && j) {
        best = D[(i - 1) * w + j - 1] + cost(i - 1, j - 1);
        b = 1;
      }
      if (i) {
        const c = D[(i - 1) * w + j] + skipF(i - 1);
        if (c < best) [best, b] = [c, 2];
      }
      if (j) {
        const c = D[i * w + j - 1] + (i === 0 || i === nf ? Math.min(edgeE(j - 1), skipE(j - 1)) : skipE(j - 1));
        if (c < best) [best, b] = [c, 3];
      }
      D[i * w + j] = best;
      B[i * w + j] = b;
    }
  }
  const to = new Array<number>(nf).fill(-1);
  let i = nf;
  let j = ne;
  while (i || j) {
    const b = B[i * w + j];
    if (b === 1) {
      to[--i] = --j;
    } else if (b === 2) i--;
    else j--;
  }
  return { to, cost: D[nf * w + ne] };
}

const HOUR = 3600000;
/** Distance to the nearest whole number of hours. */
const offHour = (x: number) => Math.abs(x - Math.round(x / HOUR) * HOUR);
/** Entries created from a file carry its time: they prove nothing about the clock. */
const ownTime = (fix: RushFix) => fix === 'take' || fix === 'extra' || fix === 'part';

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Most frequent difference between file and log times, within 30 s. */
function densest(diffs: number[]): number {
  const s = [...diffs].sort((a, b) => a - b);
  let best = 0;
  let at = 0;
  for (let lo = 0, hi = 0; hi < s.length; hi++) {
    while (s[hi] - s[lo] > 30000) lo++;
    const n = hi - lo + 1;
    if (n > best || (n === best && Math.abs(s[lo]) < Math.abs(s[at]))) [best, at] = [n, lo];
  }
  return median(s.slice(at, at + best));
}

/**
 * Pair every item of the shorter list with one of the longer, both kept in
 * order, choosing the partners with the least total distance.
 */
function pairInOrder(fs: number[], es: number[], dist: (f: number, e: number) => number): [number, number][] {
  const swap = fs.length > es.length;
  const [a, b] = swap ? [es, fs] : [fs, es];
  const cost = (i: number, j: number) => (swap ? dist(b[j], a[i]) : dist(a[i], b[j]));
  const D = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1).fill(Infinity));
  D[0].fill(0);
  for (let i = 1; i <= a.length; i++) for (let j = i; j <= b.length; j++) D[i][j] = Math.min(D[i][j - 1], D[i - 1][j - 1] + cost(i - 1, j - 1));
  const out: [number, number][] = [];
  for (let i = a.length, j = b.length; i > 0; j--) {
    if (j > i && D[i][j - 1] <= D[i][j]) continue;
    i--;
    out.unshift(swap ? [b[j - 1], a[i]] : [a[i], b[j - 1]]);
  }
  return out;
}

/* ---------- Result ---------- */

export type Doubt =
  | 'excess' // file nobody noted
  | 'missing' // noted, but no file
  | 'order' // left alone on both sides, paired by recording order
  | 'follow' // number shifted by an excess or missing file above
  | 'number' // number shifted for no visible reason
  | 'time' // times too far apart
  | 'blind' // nothing to confirm the order
  | 'check'; // the log failed a Recalage around here

export interface RushRow {
  key: string;
  file: RushFile | null;
  ev: FileEvent | null;
  /** Name computed from the log. */
  expected: string;
  doubt: Doubt | null;
  /** 'todo' sure, awaiting validation; 'check' doubtful; 'fixed' doubt cleared by hand; 'ok' validated. */
  state: 'todo' | 'check' | 'fixed' | 'ok';
  fix: RushFix | 'lost' | 'removed' | null;
  /** File time minus log time once the clock gap is removed, seconds. */
  gap: number | null;
  /** File number minus expected number. */
  shift: number;
  /** Start of the recording in real time, best estimate. */
  t: number | null;
  /** For a correction whose entry left the log. */
  text?: string;
  /** Most likely explanation of an excess or missing file. */
  hint?: 'extra' | 'notRolling' | 'lost' | 'noFile';
  /** Take of the same moment on other devices, for a file nobody noted here. */
  suggest?: string;
  /** The correction can be undone. */
  undo?: boolean;
}

export interface RushMatch {
  rows: RushRow[];
  source: TimeSource | null;
  /** Device clock minus log, seconds (null without usable times). */
  clock: number | null;
  /** Device times could be read but fit nothing (dates lost in the copy). */
  badTimes: boolean;
  segments: (RushSegment & { on: boolean })[];
  /** Some files and takes left alone can be paired by order. */
  orderable: boolean;
  counts: { files: number; ok: number; todo: number; check: number };
}

/** Events of a device already claimed by its other rushes. */
function claimed(p: Project, rush: Rush): Set<string> {
  const s = new Set<string>();
  for (const r of p.rushes) {
    if (r.id === rush.id || r.deviceId !== rush.deviceId) continue;
    for (const l of Object.values(r.links)) if (l.ev) s.add(l.ev);
    for (const id of r.lost) s.add(id);
  }
  return s;
}

export function matchRush(p: Project, rush: Rush, N: Numbering = computeNumbering(p)): RushMatch {
  const d = p.devices.find((x) => x.id === rush.deviceId)!;
  const others = claimed(p, rush);
  const segs = rushSegments(p, N, d.id);
  const inScope = (key: string) => !rush.scope || rush.scope.includes(key);
  const lost = new Set(rush.lost);
  const byId = new Map(p.events.filter((e) => usesDevice(e, d.id)).map((e) => [e.id, e as FileEvent]));
  // Decisions whose event was deleted since then are void.
  const link = (f: RushFile) => {
    const l = rush.links[f.id];
    return l && (l.ev === null || byId.has(l.ev)) ? l : undefined;
  };
  const files = orderFiles(rush.files, d);
  const pinned = new Set(files.flatMap((f) => link(f)?.ev ?? []));
  const evs = segs.flatMap((s) => s.events.filter((e) => pinned.has(e.id) || (inScope(s.key) && !others.has(e.id))));
  evs.sort((a, b) => p.events.indexOf(a) - p.events.indexOf(b));
  const free = files.filter((f) => link(f)?.fix !== 'ignore' && link(f)?.fix !== 'part');

  const stamped = d.naming === 'timestamp';
  const num = (e: FileEvent) => N.files[e.id][d.id].num;
  const fnum = new Map(free.map((f) => [f.id, stamped ? null : fileNumber(d, f.name)]));

  const evIndex = new Map(evs.map((e, j) => [e.id, j]));
  const pin = free.map((f) => {
    const l = link(f);
    return l?.ev ? evIndex.get(l.ev)! : -1;
  });
  const pinEv = new Set(pin.filter((j) => j >= 0));
  const lostJ = evs.map((e) => lost.has(e.id));
  const evDay = evs.map((e) => dayKey(e.t));

  const run = (t: ((f: RushFile) => number | null) | null, delta: number) => {
    const on = new Set(t ? free.flatMap((f) => (t(f) === null ? [] : [dayKey(t(f)! - delta)])) : []);
    return align(
      free.length,
      evs.length,
      (i, j) => {
        if (pin[i] === j) return -50;
        if (pin[i] >= 0 || pinEv.has(j) || lostJ[j]) return 1e6;
        const n = fnum.get(free[i].id);
        const x = t?.(free[i]) ?? null;
        const off = n !== null && n !== undefined && n !== num(evs[j]);
        if (x === null) return off ? 1 : 0;
        return timeCost(x - delta - evs[j].t) + (off ? 0.1 : 0);
      },
      (i) => (pin[i] >= 0 ? 0 : SKIP),
      (j) => (pinEv.has(j) || lostJ[j] ? 0 : SKIP),
      (j) => (on.has(evDay[j]) ? SKIP : EDGE),
    );
  };

  // A time in the names, on a day of the shoot, is the device's own word: it is
  // not questioned by dates that a copy or a time zone can have changed.
  const byName = (f: RushFile) => nameTime(d, f);
  const days = new Set(p.events.map((e) => dayKey(e.t)));
  const nameSure = free.length > 0 && free.every((f) => byName(f) !== null) && free.some((f) => days.has(dayKey(byName(f)!)));
  const sources: [TimeSource, (f: RushFile) => number | null][] = [['name', byName]];
  if (!nameSure) sources.push(
    ['meta', (f) => f.meta],
    ['metaEnd', (f) => (f.meta !== null && f.dur !== null ? f.meta - f.dur * 1000 : null)],
    ['mtime', (f) => (f.mtime ? f.mtime - (f.dur ?? 0) * 1000 : null)],
  );

  let best: { al: Alignment; score: number; src: TimeSource; get: (f: RushFile) => number | null; delta: number } | null = null;
  let timesSeen = false;
  if (free.length && evs.length)
    for (const [src, read] of sources) {
      const times = new Map(files.map((f) => [f.id, read(f)]));
      const get = (f: RushFile) => times.get(f.id) ?? null;
      const known = free.filter((f) => get(f) !== null);
      if (known.length < Math.max(1, free.length * 0.8)) continue;
      timesSeen = true;
      const diffs: number[] = [];
      for (const f of known) for (const e of evs) diffs.push(get(f)! - e.t);
      const cands = new Set<number>([0, densest(diffs)]);
      // Time zone or summer time never set on the device: whole hours.
      for (const h of new Set(diffs.filter((x) => Math.abs(x) < 14.5 * HOUR && offHour(x) <= 60000).map((x) => Math.round(x / HOUR)))) cands.add(h * HOUR);
      const fixed = free.flatMap((f, i) => (pin[i] >= 0 && get(f) !== null && !ownTime(link(f)!.fix) ? [get(f)! - evs[pin[i]].t] : []));
      if (fixed.length) cands.add(median(fixed));
      const named = known.flatMap((f) => evs.filter((e) => fnum.get(f.id) === num(e)).map((e) => get(f)! - e.t));
      if (named.length) cands.add(median(named));
      for (const first of cands) {
        // Refine the clock gap on the pairs it produced.
        let delta = first;
        let al = run(get, delta);
        const res = al.to.flatMap((j, i) => (j >= 0 && get(free[i]) !== null ? [get(free[i])! - evs[j].t] : []));
        if (first !== 0 && res.length) {
          delta = median(res);
          al = run(get, delta);
        }
        const near = al.to.filter((j, i) => j >= 0 && get(free[i]) !== null && Math.abs(get(free[i])! - delta - evs[j].t) <= 60000).length;
        // Chance can line a few files up with unrelated takes: the odder the
        // clock gap, the more matches it takes to believe it.
        const seen = fixed.length > 0 && Math.abs(delta - median(fixed)) < 60000;
        const share = near / free.length;
        const plain = Math.abs(delta) <= 120000;
        const hour = Math.abs(delta) < 14.5 * HOUR && offHour(delta) <= 120000;
        const enough = seen || (plain ? share >= 0.5 && (Math.abs(delta) <= 15000 || near >= 3) : hour ? near >= 2 && share >= 0.5 : near >= 5 && share >= 0.8);
        if (!enough) continue;
        const score = al.cost + Math.min(3, 0.3 * Math.log2(1 + Math.abs(delta) / 60000));
        if (!best || score < best.score - 1e-6) best = { al, score, src, get, delta };
      }
    }
  if (!best && nameSure) {
    const times = new Map(files.map((f) => [f.id, byName(f)]));
    const get = (f: RushFile) => times.get(f.id) ?? null;
    best = { al: run(get, 0), score: 0, src: 'name', get, delta: 0 };
  }
  const al = best?.al ?? run(null, 0);
  const to = al.to.map((j, i) => (pin[i] >= 0 ? pin[i] : j));

  // Order prevails over loose timings: between two sure matches, as many files
  // as entries left alone are paired, however far apart (they show as doubtful).
  const segOf = new Map(segs.flatMap((s) => s.events.map((e) => [e.id, s.key] as const)));
  const touched = new Set(to.filter((j) => j >= 0).map((j) => segOf.get(evs[j].id)));
  for (let i = 0; i < to.length; i++) {
    if (to[i] >= 0) continue;
    let k = i;
    while (k < to.length && to[k] < 0) k++;
    const lo = i > 0 ? to[i - 1] : -1;
    const hi = k < to.length ? to[k] : evs.length;
    const alone: number[] = [];
    for (let j = lo + 1; j < hi; j++) if (!pinEv.has(j) && !lostJ[j] && touched.has(segOf.get(evs[j].id))) alone.push(j);
    if (best && alone.length === k - i && alone.every((j, n) => Math.abs((best!.get(free[i + n]) ?? 0) - best!.delta - evs[j].t) < 600000)) alone.forEach((j, n) => (to[i + n] = j));
    i = k;
  }

  const est = (f: RushFile): number | null => {
    const x = best?.get(f) ?? null;
    return x === null ? null : x - best!.delta;
  };
  const fileDays = new Set(files.map(est).flatMap((t) => (t === null ? [] : [dayKey(t)])));

  // A copy is expected to hold every take of the segments it touches.
  const matched = new Set(to.filter((j) => j >= 0).map((j) => evs[j].id));
  const segments = segs
    .map((s) => ({ ...s, events: s.events.filter((e) => matched.has(e.id) || !others.has(e.id)) }))
    .filter((s) => s.events.length)
    .map((s) => ({ ...s, on: rush.scope ? rush.scope.includes(s.key) : s.events.some((e) => matched.has(e.id)) || (!matched.size && fileDays.has(dayKey(s.t))) }));
  const covered = new Set(segments.filter((s) => s.on).flatMap((s) => s.events.map((e) => e.id)));

  // Same moment, but this device had not been ticked: likely the same take.
  const suggest = new Map<string, string>();
  const near = free.flatMap((f, i) => {
    const t = est(f);
    return to[i] >= 0 || t === null ? [] : p.events.filter((e) => e.k === 'take' && !e.devices.includes(d.id)).map((e) => ({ f: f.id, id: e.id, gap: Math.abs(e.t - t) }));
  });
  // Closest pairs first, each take suggested once.
  const taken = new Set<string>();
  for (const x of near.sort((x, y) => x.gap - y.gap)) {
    if (x.gap > 60000) break;
    if (suggest.has(x.f) || taken.has(x.id)) continue;
    suggest.set(x.f, x.id);
    taken.add(x.id);
  }

  // Whatever is left alone on both sides, between two matches, is offered in
  // recording order, even when the times disagree: a guess to confirm by hand.
  const byOrder = new Set<string>();
  let orderable = false;
  for (let i = 0; i < to.length; ) {
    if (to[i] >= 0) {
      i++;
      continue;
    }
    let k = i;
    while (k < to.length && to[k] < 0) k++;
    const lo = i > 0 ? to[i - 1] : -1;
    const hi = k < to.length ? to[k] : evs.length;
    const fs = Array.from({ length: k - i }, (_, n) => i + n).filter((n) => !suggest.has(free[n].id));
    const es: number[] = [];
    for (let j = lo + 1; j < hi; j++) if (!matched.has(evs[j].id) && !lostJ[j] && covered.has(evs[j].id)) es.push(j);
    if (fs.length && es.length) orderable = true;
    if (rush.byOrder !== false)
      for (const [f, j] of pairInOrder(fs, es, (f, j) => Math.abs((est(free[f]) ?? evs[j].t) - evs[j].t))) {
        to[f] = j;
        matched.add(evs[j].id);
        byOrder.add(free[f].id);
      }
    i = k;
  }

  // Interleave files and entries, by time where a file has no entry.
  const rows: RushRow[] = [];
  const base = (e: FileEvent | null) => (e ? N.files[e.id][d.id].name : '');
  const pushMissing = (j: number) => {
    const e = evs[j];
    if (matched.has(e.id) || !covered.has(e.id)) return;
    const isLost = lost.has(e.id);
    rows.push({ key: 'e' + e.id, file: null, ev: e, expected: base(e), doubt: 'missing', state: isLost ? 'fixed' : 'check', fix: isLost ? 'lost' : null, gap: null, shift: 0, t: e.t });
  };
  let nextJ = 0;
  let freeI = 0;
  for (const f of files) {
    const l = link(f);
    if (l && (l.fix === 'ignore' || l.fix === 'part')) {
      const e = l.ev ? byId.get(l.ev)! : null;
      rows.push({ key: f.id, file: f, ev: e, expected: '', doubt: null, state: 'fixed', fix: l.fix, gap: null, shift: 0, t: est(f) });
      continue;
    }
    const j = to[freeI++];
    if (j >= nextJ) {
      while (nextJ < j) pushMissing(nextJ++);
      nextJ = j + 1;
    } else if (j < 0) {
      const at = est(f);
      const stop = to.slice(freeI).find((x) => x >= nextJ) ?? evs.length;
      while (at !== null && nextJ < stop && evs[nextJ].t < at) pushMissing(nextJ++);
    }
    const e = j >= 0 ? evs[j] : null;
    const n = fnum.get(f.id);
    const t = est(f);
    rows.push({
      key: f.id,
      file: f,
      ev: e,
      expected: base(e),
      doubt: byOrder.has(f.id) ? 'order' : e ? null : 'excess',
      state: l ? (l.fix ? 'fixed' : 'ok') : e && !byOrder.has(f.id) ? 'todo' : 'check',
      fix: l?.fix ?? null,
      gap: e && t !== null ? Math.round((t - e.t) / 1000) : null,
      shift: e && n !== null && n !== undefined ? n - num(e) : 0,
      t,
    });
  }
  while (nextJ < evs.length) pushMissing(nextJ++);

  const anomalies = rows.some((r) => r.state === 'check');
  let drift = 0; // shift explained so far
  for (const r of rows) {
    if (r.fix === 'part' || r.fix === 'ignore') continue;
    if (!r.ev) {
      drift++;
      if (r.file?.dur != null && r.file.dur < 6) r.hint = 'extra';
      continue;
    }
    if (!r.file) {
      if (r.state === 'check') drift--;
      continue;
    }
    const explained = r.shift === drift;
    drift = r.shift;
    if (r.state !== 'todo') continue;
    const st = N.status[r.ev.id]?.[d.id];
    if (r.shift !== 0) r.doubt = explained ? 'follow' : 'number';
    else if (r.gap !== null) {
      if (Math.abs(r.gap) > (stamped ? 45 : 300)) r.doubt = 'time';
    } else if (stamped) r.doubt = 'blind';
    else if (st === 'bad') r.doubt = 'check';
    else if (anomalies && st !== 'ok') r.doubt = 'blind';
    if (r.doubt) r.state = 'check';
  }
  if (best) {
    for (const r of rows) if (r.doubt === 'excess' && r.state === 'check') r.suggest = suggest.get(r.file!.id);
    if (stamped) for (const r of rows) if (r.doubt === 'missing' && r.state === 'check') r.hint = 'noFile';
  }
  // Numbers around a missing file tell whether the device rolled at all.
  if (!stamped)
    rows.forEach((r, i) => {
      if (r.doubt !== 'missing') return;
      const next = rows.slice(i + 1).find((x) => x.file && x.ev);
      if (next) r.hint = next.shift < 0 ? 'notRolling' : next.shift === 0 ? 'lost' : undefined;
    });

  for (const g of rush.removed) {
    const at = rows.findIndex((r) => (r.t ?? -Infinity) > g.t);
    rows.splice(at < 0 ? rows.length : at, 0, { key: 'x' + g.id, file: null, ev: null, expected: g.name, doubt: null, state: 'fixed', fix: 'removed', gap: null, shift: 0, t: g.t, text: g.text, undo: !!g.back });
  }
  for (const r of rows) if (r.state === 'fixed' && r.fix !== 'removed') r.undo = true;

  const cnt = (s: RushRow['state']) => rows.filter((r) => r.state === s).length;
  return {
    rows,
    source: best?.src ?? null,
    clock: best ? Math.round(best.delta / 1000) + (best.src === 'name' ? Number(d.clockOffset) || 0 : 0) : null,
    badTimes: timesSeen && !best && evs.length > 0,
    segments,
    orderable,
    counts: { files: files.length, ok: cnt('ok') + cnt('fixed'), todo: cnt('todo'), check: cnt('check') },
  };
}

/* ---------- Decisions (mutate a draft) ---------- */

const rushOf = (p: Project, id: string) => p.rushes.find((r) => r.id === id)!;

/** Validate matches: `sure` pairs, or doubtful ones confirmed by hand. */
export function validateRows(p: Project, rushId: string, rows: RushRow[]) {
  const r = rushOf(p, rushId);
  for (const x of rows) if (x.file && x.ev) r.links[x.file.id] = { ev: x.ev.id, fix: x.state === 'check' ? 'confirm' : '' };
}

/** Accept pairs offered by order; the log takes the device's numbers where they jump. */
export function confirmOrder(p: Project, rushId: string, rows: RushRow[]) {
  let shift = 0;
  for (const r of rows) {
    if (r.shift && r.shift !== shift) recalibrate(p, rushId, r);
    else validateRows(p, rushId, [r]);
    shift = r.shift;
  }
}

/** Undo one decision, and what it changed in the log. */
export function clearDecision(p: Project, rushId: string, row: RushRow) {
  const r = rushOf(p, rushId);
  if (row.fix === 'removed') {
    const g = r.removed.find((x) => 'x' + x.id === row.key);
    if (g?.back) putBack(p, r, g.back);
    r.removed = r.removed.filter((x) => x !== g);
  } else if (row.file) undoLink(p, r, row.file.id);
  else if (row.ev) r.lost = r.lost.filter((id) => id !== row.ev!.id);
}

function undoLink(p: Project, r: Rush, fileId: string) {
  const l = r.links[fileId];
  delete r.links[fileId];
  if (!l?.ev) return;
  if (l.fix === 'take' || l.fix === 'extra') p.events = p.events.filter((e) => e.id !== l.ev);
  if (l.fix === 'attach') {
    const e = p.events.find((x) => x.id === l.ev);
    if (e?.k === 'take') e.devices = e.devices.filter((x) => x !== r.deviceId);
  }
}

function putBack(p: Project, r: Rush, back: LogEvent) {
  const e = p.events.find((x) => x.id === back.id);
  if (e) {
    if (e.k === 'take' && !e.devices.includes(r.deviceId)) e.devices = p.devices.map((d) => d.id).filter((id) => id === r.deviceId || e.devices.includes(id));
    return;
  }
  const at = p.events.findIndex((x) => x.t > back.t);
  p.events.splice(at < 0 ? p.events.length : at, 0, back);
}

/** Match again from scratch. Corrections made before they could be undone stay in the log. */
export function restartRush(p: Project, rushId: string) {
  const r = rushOf(p, rushId);
  for (const id of Object.keys(r.links)) undoLink(p, r, id);
  for (const g of r.removed) if (g.back) putBack(p, r, g.back);
  Object.assign(r, { links: {}, lost: [], removed: [], scope: null, savedAt: null });
}

/** Tie a file to another entry of the log. */
export function relink(p: Project, rushId: string, fileId: string, eventId: string) {
  const r = rushOf(p, rushId);
  for (const [k, l] of Object.entries(r.links)) if (l.ev === eventId && l.fix !== 'part') delete r.links[k];
  r.lost = r.lost.filter((id) => id !== eventId);
  r.links[fileId] = { ev: eventId, fix: 'confirm' };
}

/** Where, in the log, a file with no entry was recorded: between its neighbours, by time. */
function slot(p: Project, rows: RushRow[], row: RushRow): { index: number; t: number } {
  const i = rows.indexOf(row);
  // A pair offered by order says nothing about when the file was recorded.
  const sure = (r: RushRow) => r.ev && r.doubt !== 'order';
  const at = (r: RushRow | undefined) => (r ? p.events.findIndex((e) => e.id === r.ev!.id) : -1);
  const prev = at(rows.slice(0, i).reverse().find(sure));
  const nextI = at(rows.slice(i + 1).find(sure));
  const next = nextI > prev ? nextI : p.events.length;
  const lo = prev >= 0 ? p.events[prev].t : Math.min(p.events[next]?.t ?? Infinity, row.t ?? Infinity, Date.now()) - 60000;
  const hi = next < p.events.length ? p.events[next].t : (row.t !== null ? Math.max(row.t, lo) : lo + 60000);
  const t = Math.round(row.t !== null && row.t > lo && row.t < hi ? row.t : row.t !== null && next >= p.events.length ? hi : (lo + hi) / 2);
  let index = next;
  for (let k = prev + 1; k < next; k++)
    if (p.events[k].t > t) {
      index = k;
      break;
    }
  return { index, t };
}

/** The file is a real take that nobody launched. */
export function addForgottenTake(p: Project, rushId: string, rows: RushRow[], row: RushRow, shotIds: string[], deviceIds: string[]): TakeEvent {
  const { index, t } = slot(p, rows, row);
  const ev: TakeEvent = { id: uid(), k: 'take', t, shots: shotIds, devices: p.devices.map((d) => d.id).filter((id) => deviceIds.includes(id)), r: null, passes: [], tags: [], c: '' };
  p.events.splice(index, 0, ev);
  rushOf(p, rushId).links[row.file!.id] = { ev: ev.id, fix: 'take' };
  return ev;
}

/** The take was noted, but not that this device was rolling. */
export function attachToTake(p: Project, rushId: string, fileId: string, takeId: string) {
  const r = rushOf(p, rushId);
  const e = p.events.find((x) => x.id === takeId);
  if (e?.k !== 'take') return;
  if (!e.devices.includes(r.deviceId)) e.devices = p.devices.map((d) => d.id).filter((id) => id === r.deviceId || e.devices.includes(id));
  r.links[fileId] = { ev: takeId, fix: 'attach' };
}

export function addForgottenExtra(p: Project, rushId: string, rows: RushRow[], row: RushRow) {
  const r = rushOf(p, rushId);
  const { index, t } = slot(p, rows, row);
  const ev: ExtraEvent = { id: uid(), k: 'extra', t, device: r.deviceId };
  p.events.splice(index, 0, ev);
  r.links[row.file!.id] = { ev: ev.id, fix: 'extra' };
}

/** Make the log follow the device: the entry's file has this number. */
export function setNumberAt(p: Project, deviceId: string, eventId: string, value: number) {
  const i = p.events.findIndex((e) => e.id === eventId);
  if (i < 0) return;
  p.events.splice(i, 0, { id: uid(), k: 'set', t: p.events[i].t - 1, device: deviceId, value });
}

/** After a file that has no entry of its own: keep the numbers of the next ones right. */
function catchUp(p: Project, rushId: string, rows: RushRow[], row: RushRow) {
  const r = rushOf(p, rushId);
  const d = p.devices.find((x) => x.id === r.deviceId)!;
  if (d.naming === 'timestamp') return;
  const next = rows.slice(rows.indexOf(row) + 1).find((x) => x.file && x.ev);
  if (!next || !next.shift) return;
  const n = fileNumber(d, next.file!.name);
  if (n !== null) setNumberAt(p, d.id, next.ev!.id, n);
}

export function ignoreFile(p: Project, rushId: string, rows: RushRow[], row: RushRow) {
  catchUp(p, rushId, rows, row);
  rushOf(p, rushId).links[row.file!.id] = { ev: null, fix: 'ignore' };
}

/** The entry this file would continue, if any: the previous file's. */
export function previousEvent(rows: RushRow[], row: RushRow): FileEvent | null {
  return rows.slice(0, rows.indexOf(row)).reverse().find((r) => r.file && r.ev)?.ev ?? null;
}

export function markPart(p: Project, rushId: string, rows: RushRow[], row: RushRow) {
  const e = previousEvent(rows, row);
  if (!e) return;
  catchUp(p, rushId, rows, row);
  rushOf(p, rushId).links[row.file!.id] = { ev: e.id, fix: 'part' };
}

/** The doubtful number is right: note a Recalage there and confirm the pair. */
export function recalibrate(p: Project, rushId: string, row: RushRow) {
  const r = rushOf(p, rushId);
  const d = p.devices.find((x) => x.id === r.deviceId)!;
  const n = fileNumber(d, row.file!.name);
  if (n !== null) setNumberAt(p, d.id, row.ev!.id, n);
  r.links[row.file!.id] = { ev: row.ev!.id, fix: 'confirm' };
}

/** The entry was noted by mistake, for this device only or altogether. */
export function removeWrong(p: Project, rushId: string, row: RushRow, label: string, whole: boolean) {
  const r = rushOf(p, rushId);
  const e = p.events.find((x) => x.id === row.ev!.id);
  if (!e) return;
  const back: LogEvent = JSON.parse(JSON.stringify(e));
  if (e.k === 'take' && !whole && e.devices.length > 1) e.devices = e.devices.filter((x) => x !== r.deviceId);
  else p.events = p.events.filter((x) => x !== e);
  r.removed.push({ id: uid(), name: row.expected, text: label, t: e.t, back });
}

export function markLost(p: Project, rushId: string, eventId: string) {
  const r = rushOf(p, rushId);
  if (!r.lost.includes(eventId)) r.lost.push(eventId);
}

/* ---------- What other views need ---------- */

export interface RushIndex {
  /** Real file names, by event then device. */
  real: Record<string, Record<string, string[]>>;
  /** Files known to be lost, by event then device. */
  lost: Record<string, Record<string, true>>;
  /** Takes whose files were found and checked on every device. */
  takes: Set<string>;
}

export function rushIndex(p: Pick<Project, 'rushes' | 'events'>): RushIndex {
  const out: RushIndex = { real: {}, lost: {}, takes: new Set() };
  for (const r of p.rushes) {
    const parts: string[] = [];
    for (const f of r.files) {
      const l = r.links[f.id];
      if (!l?.ev) continue;
      if (l.fix === 'part') parts.push(f.id);
      else ((out.real[l.ev] ??= {})[r.deviceId] ??= []).push(f.name, ...f.also);
    }
    for (const id of parts) {
      const f = r.files.find((x) => x.id === id)!;
      ((out.real[r.links[id].ev!] ??= {})[r.deviceId] ??= []).push(f.name, ...f.also);
    }
    for (const id of r.lost) (out.lost[id] ??= {})[r.deviceId] = true;
  }
  for (const e of p.events)
    if (e.k === 'take' && e.devices.length && e.devices.every((d) => out.real[e.id]?.[d] || out.lost[e.id]?.[d])) out.takes.add(e.id);
  return out;
}

/** Entries of a device not checked in any rush yet. */
export function pendingCount(p: Project, ix: RushIndex, deviceId: string): number {
  return p.events.filter((e) => e.k === 'take' && e.devices.includes(deviceId) && !ix.real[e.id]?.[deviceId] && !ix.lost[e.id]?.[deviceId]).length;
}

