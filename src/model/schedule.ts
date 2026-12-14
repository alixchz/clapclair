import { bestRank, type Numbering } from './numbering';
import type { DayItem, Project, ShootDay, Shot, TakeEvent } from './types';

export type ShotStatus = 'todo' | 'started' | 'done' | 'skipped';

export const STATUS_LABEL: Record<ShotStatus, string> = {
  todo: 'À tourner',
  started: 'Commencé',
  done: 'Dans la boîte',
  skipped: 'Abandonné',
};

export function shotStatus(s: Shot, N: Numbering): ShotStatus {
  if (s.skipped) return 'skipped';
  if (s.done) return 'done';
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
}

export interface DayTiming {
  items: TimedItem[];
  total: number;
  start: number;
  end: number;
  /** Minutes past the planned end of day (0 if it fits). */
  overflow: number;
}

export function dayTiming(day: ShootDay, shots: Map<string, Shot>, defaultMin: number): DayTiming {
  const start = toMin(day.start);
  let t = start;
  const items: TimedItem[] = [];
  for (const it of day.items) {
    const minutes = it.kind === 'block' ? Math.max(0, Number(it.minutes) || 0) : shotMinutes(shots.get(it.shotId), defaultMin);
    items.push({ item: it, start: t, end: t + minutes, minutes });
    t += minutes;
  }
  const endPlanned = toMin(day.end) || start;
  return { items, total: t - start, start, end: t, overflow: Math.max(0, t - endPlanned) };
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
