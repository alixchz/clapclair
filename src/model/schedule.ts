import { bestRank, type Numbering } from './numbering';
import type { DayItem, Project, ShootDay, Shot, TakeEvent } from './types';

export type ShotStatus = 'todo' | 'started' | 'done' | 'derushed' | 'skipped';

export const STATUS_LABEL: Record<ShotStatus, string> = {
  todo: 'À tourner',
  started: 'Commencé',
  done: 'Dans la boîte',
  derushed: 'Dérushé',
  skipped: 'Abandonné',
};

/** Statuses meaning there is nothing left to shoot. */
export const isWrapped = (st: ShotStatus | undefined) => st === 'done' || st === 'derushed';

/** `derushed`: ids of the takes whose files were all found and checked. */
export function shotStatus(s: Shot, N: Numbering, derushed: Set<string>): ShotStatus {
  if (s.skipped) return 'skipped';
  if (s.done) {
    const ids = N.shotTakes[s.id] ?? [];
    return ids.length && ids.every((id) => derushed.has(id)) ? 'derushed' : 'done';
  }
  return (N.shotTakes[s.id]?.length ?? 0) > 0 ? 'started' : 'todo';
}

/** Best rating among the takes of a shot, -1 if none. */
export function shotBest(shotId: string, N: Numbering, events: Map<string, TakeEvent>): number {
  let b = -1;
  for (const id of N.shotTakes[shotId] ?? []) {
    const t = events.get(id);
    if (t) b = Math.max(b, bestRank(t));
  }
  return b;
}

export function takeMap(p: Pick<Project, 'events'>): Map<string, TakeEvent> {
  const m = new Map<string, TakeEvent>();
  for (const e of p.events) if (e.k === 'take') m.set(e.id, e);
  return m;
}

export const toMin = (hhmm: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

export const fmtMin = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const fmtDuration = (min: number): string => {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;
};

export function shotMinutes(s: Shot | undefined, defaultMin: number): number {
  if (!s) return 0;
  return s.shootMin ?? defaultMin;
}

export interface TimedItem {
  item: DayItem;
  start: number;
  end: number;
  minutes: number;
  /** Start according to the plan, before any "on en est là". */
  planned: number;
}

export interface DayTiming {
  items: TimedItem[];
  total: number;
  start: number;
  end: number;
  /** Minutes past the planned end of day (0 if it fits). */
  overflow: number;
  /** Minutes late (or ahead, < 0) at the end of the day compared with the plan. */
  shift: number;
}

export function dayTiming(day: ShootDay, shots: Map<string, Shot>, defaultMin: number): DayTiming {
  const start = toMin(day.start);
  let t = start;
  let plan = start;
  const items: TimedItem[] = [];
  for (const it of day.items) {
    const minutes = it.kind === 'block' ? Math.max(0, Number(it.minutes) || 0) : shotMinutes(shots.get(it.shotId), defaultMin);
    const real = day.real?.[it.id];
    const prev = items[items.length - 1];
    // Void if the item was since moved after others that started later.
    if (real !== undefined && real >= (prev?.start ?? 0)) {
      if (prev) prev.end = Math.max(prev.start, Math.min(prev.end, real));
      t = real;
    }
    items.push({ item: it, start: t, end: t + minutes, minutes, planned: plan });
    t += minutes;
    plan += minutes;
  }
  const endPlanned = toMin(day.end) || start;
  return { items, total: t - start, start, end: t, overflow: Math.max(0, t - endPlanned), shift: t - plan };
}

/** Minutes since the day's midnight if the day is being shot now (a night shoot runs past 24:00), else null. */
export function nowInDay(day: ShootDay, tm: DayTiming, now: Date): number | null {
  if (!day.date) return null;
  const midnight = new Date(day.date + 'T00:00:00');
  if (Number.isNaN(midnight.getTime())) return null;
  const same = midnight.toDateString() === now.toDateString();
  const min = now.getHours() * 60 + now.getMinutes();
  if (same) return min;
  midnight.setDate(midnight.getDate() + 1);
  return midnight.toDateString() === now.toDateString() && tm.end > 1440 && min + 1440 <= tm.end + 120 ? min + 1440 : null;
}

export interface Progress {
  /** Item the clock is in (items.length once the day is over)... */
  index: number;
  /** ...and how far into it, 0 to 1. */
  frac: number;
  /** Minutes late (> 0) or ahead (< 0), judged on the first shot not in the can. */
  late: number;
  /** Item the team is on, as far as statuses tell. */
  current: string | null;
  /** End of the day if the delay holds. */
  end: number;
}

export function dayProgress(tm: DayTiming, now: number, over: (shotId: string) => boolean): Progress {
  let index = tm.items.findIndex((x) => x.end > now);
  if (index < 0) index = tm.items.length;
  const cur = tm.items[index];
  const frac = cur && cur.minutes ? Math.max(0, Math.min(1, (now - cur.start) / (cur.end - cur.start || 1))) : 0;
  const isOver = (x: TimedItem) => x.item.kind === 'shot' && over(x.item.shotId);
  const i = tm.items.findIndex((x) => x.item.kind === 'shot' && !isOver(x));
  let late = 0;
  if (i >= 0) {
    // A break before the next shot is not time gained.
    let j = i;
    while (j > 0 && tm.items[j - 1].item.kind === 'block') j--;
    if (now > tm.items[i].end) late = now - tm.items[i].end;
    else if (j > 0 && now < tm.items[j].start) late = now - tm.items[j].start;
  }
  return { index, frac, late, current: i >= 0 ? tm.items[i].item.id : null, end: tm.end + (i >= 0 ? late : 0) };
}

/** shotId -> dayId for every scheduled shot. */
export function scheduledDay(days: ShootDay[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const d of days) for (const it of d.items) if (it.kind === 'shot') m.set(it.shotId, d.id);
  return m;
}

export function dayTitle(d: ShootDay, index: number): string {
  const parts: string[] = [];
  parts.push(d.label || `Jour ${index + 1}`);
  if (d.date) {
    const dt = new Date(d.date + 'T12:00:00');
    if (!Number.isNaN(dt.getTime()))
      parts.push(dt.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }));
  }
  return parts.join(', ');
}

/**
 * Natural comparison for shot labels: "2" < "10", "5.a" < "5.b" < "6".
 */
export function compareLabels(a: string, b: string): number {
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}

/** Shots that still have to be placed in the plan (not skipped, not scheduled). */
export function unscheduledShots(p: Pick<Project, 'shots' | 'days'>): Shot[] {
  const sched = scheduledDay(p.days);
  return p.shots.filter((s) => !s.skipped && !sched.has(s.id));
}
