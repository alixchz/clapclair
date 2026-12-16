import { makeDay, uid } from './factory';
import type { DayItem, Project, Rating, ShootDay, TakeEvent } from './types';

/**
 * Mutations applied to a draft copy of the project (see store.update).
 * Kept here, free of React, so they are unit tested.
 */

export function launchTake(p: Project, shotIds: string[], t = Date.now()): TakeEvent | null {
  const devices = p.devices.filter((d) => p.settings.rolling[d.id]).map((d) => d.id);
  if (!devices.length || !shotIds.length) return null;
  const ev: TakeEvent = { id: uid(), k: 'take', t, shots: [...shotIds], devices, r: null, passes: [], tags: [], c: '' };
  p.events.push(ev);
  return ev;
}

export function findTake(p: Project, id: string): TakeEvent | undefined {
  const e = p.events.find((x) => x.id === id);
  return e?.k === 'take' ? e : undefined;
}

export function rateTake(p: Project, id: string, r: Rating) {
  const t = findTake(p, id);
  if (t) t.r = t.r === r ? null : r;
}

/** Insert a forgotten take or a stray file just before an event; the log renumbers itself. */
export function insertBefore(p: Project, beforeId: string, kind: 'take' | 'extra', opts: { shotIds?: string[]; device?: string } = {}) {
  const i = p.events.findIndex((e) => e.id === beforeId);
  if (i < 0) return null;
  const prev = p.events[i - 1];
  const t = prev ? Math.round((prev.t + p.events[i].t) / 2) : p.events[i].t - 1000;
  const ev =
    kind === 'take'
      ? ({
          id: uid(),
          k: 'take',
          t,
          shots: opts.shotIds ?? [],
          devices: p.devices.filter((d) => p.settings.rolling[d.id]).map((d) => d.id),
          r: null,
          passes: [],
          tags: [],
          c: '',
        } satisfies TakeEvent)
      : { id: uid(), k: 'extra' as const, t, device: opts.device ?? p.devices[0].id };
  p.events.splice(i, 0, ev);
  return ev;
}

export function addDeviceEvent(p: Project, k: 'extra' | 'format' | 'set' | 'check', device: string, value?: number, t = Date.now()) {
  const ev =
    k === 'set' || k === 'check' ? { id: uid(), k, t, device, value: value ?? 0 } : { id: uid(), k, t, device };
  p.events.push(ev);
  return ev;
}

export function removeEvent(p: Project, id: string) {
  p.events = p.events.filter((e) => e.id !== id);
}

/* ---------- Planning ---------- */

export function addDay(p: Project, over: Partial<ShootDay> = {}): ShootDay {
  const last = p.days[p.days.length - 1];
  let date = '';
  if (last?.date) {
    const d = new Date(last.date + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    date = d.toISOString().slice(0, 10);
  }
  const day = makeDay({ date, start: last?.start ?? '09:00', end: last?.end ?? '19:00', label: `Jour ${p.days.length + 1}`, ...over });
  p.days.push(day);
  return day;
}

/** Remove shots from wherever they are scheduled. */
export function unschedule(p: Project, shotIds: string[]) {
  const set = new Set(shotIds);
  for (const d of p.days) d.items = d.items.filter((it) => it.kind !== 'shot' || !set.has(it.shotId));
}

/** Put shots in a day (moving them if they were elsewhere), at `index` or at the end. */
export function scheduleShots(p: Project, dayId: string, shotIds: string[], index?: number) {
  const day = p.days.find((d) => d.id === dayId);
  if (!day) return;
  unschedule(p, shotIds);
  const items: DayItem[] = shotIds.map((shotId) => ({ id: uid(), kind: 'shot', shotId }));
  const at = index === undefined ? day.items.length : Math.max(0, Math.min(index, day.items.length));
  day.items.splice(at, 0, ...items);
}

/** Move an item (shot or block) to another position, possibly in another day. */
export function moveItem(p: Project, itemId: string, toDayId: string, toIndex: number) {
  let item: DayItem | undefined;
  let fromDay: ShootDay | undefined;
  let fromIndex = -1;
  for (const d of p.days) {
    const i = d.items.findIndex((it) => it.id === itemId);
    if (i >= 0) {
      item = d.items[i];
      fromDay = d;
      fromIndex = i;
    }
  }
  const to = p.days.find((d) => d.id === toDayId);
  if (!item || !fromDay || !to) return;
  fromDay.items.splice(fromIndex, 1);
  let at = toIndex;
  if (fromDay === to && fromIndex < toIndex) at--;
  to.items.splice(Math.max(0, Math.min(at, to.items.length)), 0, item);
}

export function addBlock(p: Project, dayId: string, label: string, minutes: number, index?: number) {
  const day = p.days.find((d) => d.id === dayId);
  if (!day) return;
  const it: DayItem = { id: uid(), kind: 'block', label, minutes };
  day.items.splice(index ?? day.items.length, 0, it);
}

export function removeItem(p: Project, itemId: string) {
  for (const d of p.days) d.items = d.items.filter((it) => it.id !== itemId);
}

export function deleteShots(p: Project, ids: string[]) {
  const set = new Set(ids);
  p.shots = p.shots.filter((s) => !set.has(s.id));
  unschedule(p, ids);
  for (const x of p.props) x.shotIds = x.shotIds.filter((id) => !set.has(id));
  for (const e of p.events) if (e.k === 'take') e.shots = e.shots.filter((id) => !set.has(id));
  if (p.settings.currentShotId && set.has(p.settings.currentShotId)) p.settings.currentShotId = null;
}

export function deleteDevice(p: Project, id: string) {
  if (p.devices.length <= 1) return;
  p.devices = p.devices.filter((d) => d.id !== id);
  p.events = p.events.filter((e) => e.k === 'take' || e.device !== id);
  for (const e of p.events) if (e.k === 'take') e.devices = e.devices.filter((x) => x !== id);
  delete p.settings.rolling[id];
}

export function deleteField(p: Project, id: string) {
  p.fields = p.fields.filter((f) => f.id !== id);
  for (const s of p.shots) delete s.values[id];
}

/* ---------- Scenes and characters ---------- */

export function assignScene(p: Project, shotIds: string[], sceneId: string | null) {
  const set = new Set(shotIds);
  for (const s of p.shots) if (set.has(s.id)) s.sceneId = sceneId;
}

export function deleteScene(p: Project, id: string) {
  p.scenes = p.scenes.filter((s) => s.id !== id);
  for (const s of p.shots) if (s.sceneId === id) s.sceneId = null;
  for (const c of p.characters) for (const k of c.costumes) k.sceneIds = k.sceneIds.filter((x) => x !== id);
}
