import type { Device, LogEvent, Project, Rating, TakeEvent } from './types';

/**
 * File numbers are never stored: they are derived from the event log of each
 * device. Inserting a forgotten take or a false start anywhere in the log
 * renumbers everything after it.
 */

export interface FileRef {
  num: number;
  card: number;
  name: string;
}

export type CheckState = 'pending' | 'ok' | 'bad';

export interface CheckResult {
  value: number;
  expected: number;
  ok: boolean;
  name: string;
}

export interface Numbering {
  /** files[eventId][deviceId] */
  files: Record<string, Record<string, FileRef>>;
  next: Record<string, FileRef>;
  checks: Record<string, CheckResult>;
  /** For format/set events: what the next file is right after. */
  after: Record<string, { card: number; next: string }>;
  /** status[takeId][deviceId]: verified by a later check, contradicted, or not yet checked. */
  status: Record<string, Record<string, CheckState>>;
  /** Number of takes since the last check, per device. */
  sinceCheck: Record<string, number>;
  lastCheck: Record<string, CheckResult | undefined>;
  /** Takes of each shot, in log order. */
  shotTakes: Record<string, string[]>;
  /** takeIndex[takeId][shotId] = 1-based take number within that shot. */
  takeIndex: Record<string, Record<string, number>>;
}

export function fileName(d: Pick<Device, 'prefix' | 'digits' | 'ext'>, n: number): string {
  const digits = Math.max(0, Math.min(10, Number(d.digits) || 0));
  return d.prefix + String(n).padStart(digits, '0') + d.ext;
}

const TS_TOKENS = /AAAA|YYYY|AA|YY|JJ|DD|HH|MM|mm|SS|ss/g;

/**
 * Format a date with French (or English) tokens, in local time:
 * JJ/DD day, MM month, AA/YY or AAAA/YYYY year, HH hour, SS seconds.
 * MM means minutes when it comes right after HH (as in HHMMSS), month
 * otherwise; "mm" is always minutes. Other characters are kept as is.
 */
export function formatTimestamp(fmt: string, date: Date): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  let prev = '';
  return fmt.replace(TS_TOKENS, (tok) => {
    let out: string;
    switch (tok) {
      case 'AAAA':
      case 'YYYY':
        out = String(date.getFullYear());
        break;
      case 'AA':
      case 'YY':
        out = p2(date.getFullYear() % 100);
        break;
      case 'JJ':
      case 'DD':
        out = p2(date.getDate());
        break;
      case 'HH':
        out = p2(date.getHours());
        break;
      case 'MM':
        out = prev === 'HH' ? p2(date.getMinutes()) : p2(date.getMonth() + 1);
        break;
      case 'mm':
        out = p2(date.getMinutes());
        break;
      default:
        out = p2(date.getSeconds());
    }
    prev = tok;
    return out;
  });
}

/** Problems worth a warning in the device editor. */
export function timestampFormatIssues(fmt: string): string[] {
  const toks = fmt.match(TS_TOKENS) ?? [];
  const issues: string[] = [];
  if (!toks.some((t) => t === 'SS' || t === 'ss')) issues.push('sans les secondes, deux prises de la même minute auront le même nom');
  if (!toks.some((t) => t === 'JJ' || t === 'DD')) issues.push('sans le jour, deux journées de tournage peuvent donner le même nom');
  return issues;
}

/** File name of a take recorded by a timestamp-named device. */
export function timestampName(d: Pick<Device, 'prefix' | 'ext' | 'tsFormat' | 'clockOffset'>, t: number): string {
  return d.prefix + formatTimestamp(d.tsFormat || 'JJMMAA_HHMMSS', new Date(t + (Number(d.clockOffset) || 0) * 1000)) + d.ext;
}

export function computeNumbering(p: Pick<Project, 'devices' | 'events'>): Numbering {
  const N: Numbering = {
    files: {},
    next: {},
    checks: {},
    after: {},
    status: {},
    sinceCheck: {},
    lastCheck: {},
    shotTakes: {},
    takeIndex: {},
  };
  for (const d of p.devices) {
    let ctr = Number(d.start) || 0;
    let card = 1;
    const stamped = d.naming === 'timestamp';
    const put = (evId: string, t: number) => {
      (N.files[evId] ??= {})[d.id] = { num: ctr, card, name: stamped ? timestampName(d, t) : fileName(d, ctr) };
      ctr++;
    };
    for (const ev of p.events) {
      if (ev.k === 'take') {
        if (ev.devices.includes(d.id)) put(ev.id, ev.t);
        continue;
      }
      if (ev.device !== d.id) continue;
      if (ev.k === 'extra') put(ev.id, ev.t);
      else if (ev.k === 'format') {
        card++;
        if (d.fmt === 'reset') ctr = Number(d.reset) || 0;
        N.after[ev.id] = { card, next: fileName(d, ctr) };
      } else if (ev.k === 'set') {
        ctr = Number(ev.value) || 0;
        N.after[ev.id] = { card, next: fileName(d, ctr) };
      } else if (ev.k === 'check') {
        const v = Number(ev.value);
        const r = { value: v, expected: ctr - 1, ok: v === ctr - 1, name: fileName(d, v) };
        N.checks[ev.id] = r;
        N.lastCheck[d.id] = r;
      }
    }
    N.next[d.id] = { num: ctr, card, name: fileName(d, ctr) };

    // Walk backwards: a take is verified by the first check that follows it.
    let st: CheckState = 'pending';
    let since = 0;
    let seenCheck = false;
    for (let i = p.events.length - 1; i >= 0; i--) {
      const ev = p.events[i];
      if (ev.k === 'take') {
        if (!ev.devices.includes(d.id)) continue;
        (N.status[ev.id] ??= {})[d.id] = st;
        if (!seenCheck) since++;
      } else if (ev.device === d.id) {
        if (ev.k === 'check') {
          st = N.checks[ev.id].ok ? 'ok' : 'bad';
          seenCheck = true;
        } else if (ev.k === 'set' || ev.k === 'format') st = 'pending';
      }
    }
    N.sinceCheck[d.id] = since;
  }
  for (const ev of p.events) {
    if (ev.k !== 'take') continue;
    N.takeIndex[ev.id] = {};
    for (const s of ev.shots) {
      const arr = (N.shotTakes[s] ??= []);
      arr.push(ev.id);
      N.takeIndex[ev.id][s] = arr.length;
    }
  }
  return N;
}

export const RATING_RANK: Record<Rating, number> = { ng: 0, ok: 1, tb: 2 };
export const RATING_LABEL: Record<Rating, string> = { ng: 'NG', ok: 'OK', tb: 'TB' };
export const RATINGS: Rating[] = ['ng', 'ok', 'tb'];

/** Best rating of a take, considering its passes. -1 when unrated. */
export function bestRank(t: TakeEvent): number {
  let b = t.r ? RATING_RANK[t.r] : -1;
  for (const p of t.passes) if (p) b = Math.max(b, RATING_RANK[p]);
  return b;
}

export const isGoodTake = (t: TakeEvent) => bestRank(t) >= 1;

export function takeSummary(t: TakeEvent): string {
  const parts: string[] = [];
  if (t.r) parts.push(RATING_LABEL[t.r]);
  if (t.passes.length)
    parts.push('passages ' + t.passes.map((p, i) => `${i + 1}${p ? ' ' + RATING_LABEL[p] : ''}`).join(', '));
  if (t.tags.length) parts.push(t.tags.join(', '));
  if (t.c) parts.push(t.c);
  return parts.join(' ; ');
}

export function isTake(e: LogEvent): e is TakeEvent {
  return e.k === 'take';
}
