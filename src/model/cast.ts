import { makeCharacter, makeScene } from './factory';
import { propKey, splitItems } from './props';
import { compareLabels, dayTiming, type ShotStatus } from './schedule';
import type { Character, FieldValue, Project, Scene, Shot } from './types';

/* ---------- Characters ---------- */

/** Items of a "characters" cell: like props, plus "P1 / P2" on one line. */
export function splitCharacters(v: FieldValue): string[] {
  return splitItems(v).flatMap((x) => x.split(/\s+\/\s+|\s*\+\s*|\s+et\s+/i).map((y) => y.trim()).filter(Boolean));
}

const charKeys = (c: Character) => [c.name, ...c.aliases].map(propKey).filter(Boolean);

export interface CastLinks {
  /** shotId -> character ids, in the order of the cell. */
  byShot: Map<string, string[]>;
  /** characterId -> shot ids, in fiction order. */
  byChar: Map<string, string[]>;
  /** Names found in shots that match no character yet. */
  unknown: string[];
}

/**
 * Links are computed live from the characters property of each shot, so
 * editing a shot (or renaming / merging a character) is reflected at once.
 */
export function castLinks(p: Pick<Project, 'fields' | 'shots' | 'characters'>): CastLinks {
  const fields = p.fields.filter((f) => f.role === 'characters');
  const index = new Map<string, string>();
  for (const c of p.characters) for (const k of charKeys(c)) if (!index.has(k)) index.set(k, c.id);
  const byShot = new Map<string, string[]>();
  const byChar = new Map<string, string[]>(p.characters.map((c) => [c.id, []]));
  const unknown = new Map<string, string>();
  for (const s of p.shots) {
    const ids: string[] = [];
    for (const f of fields)
      for (const item of splitCharacters(s.values[f.id])) {
        const k = propKey(item);
        const id = index.get(k);
        if (id) {
          if (!ids.includes(id)) ids.push(id);
        } else if (k && !unknown.has(k)) unknown.set(k, item);
      }
    byShot.set(s.id, ids);
    for (const id of ids) byChar.get(id)!.push(s.id);
  }
  return { byShot, byChar, unknown: [...unknown.values()] };
}

/** Create a character for every name of the shot list that has none yet. */
export function extractCharacters(p: Pick<Project, 'fields' | 'shots' | 'characters'>): { characters: Character[]; added: number } {
  const { unknown } = castLinks(p);
  const added = unknown.map((n) => makeCharacter(n.charAt(0).toUpperCase() + n.slice(1), { aliases: [n] }));
  return { characters: [...p.characters, ...added], added: added.length };
}

/** Merge characters into the first one: its name, the others become aliases. */
export function mergeCharacters(chars: Character[], ids: string[], name?: string): Character[] {
  const sel = ids.map((id) => chars.find((c) => c.id === id)).filter((c): c is Character => !!c);
  if (sel.length < 2) return chars;
  const [target, ...rest] = sel;
  const merged: Character = {
    ...target,
    name: name?.trim() || target.name,
    actor: target.actor || rest.find((c) => c.actor)?.actor || '',
    contact: target.contact || rest.find((c) => c.contact)?.contact || '',
    notes: sel.map((c) => c.notes).filter(Boolean).join('\n'),
    aliases: [...new Set(sel.flatMap((c) => [...c.aliases, c.name]))],
    costumes: sel.flatMap((c) => c.costumes),
  };
  const drop = new Set(rest.map((c) => c.id));
  return chars.filter((c) => !drop.has(c.id)).map((c) => (c.id === target.id ? merged : c));
}

export interface ActorDay {
  dayId: string;
  dayIndex: number;
  /** Minutes since midnight; null in "order only" planning. */
  start: number | null;
  end: number | null;
  shotIds: string[];
}

/** Shooting days of each character, with the time window of their shots. */
export function actorSchedule(p: Project, links: CastLinks): Map<string, ActorDay[]> {
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const timed = p.settings.planningMode === 'timed';
  const out = new Map<string, ActorDay[]>(p.characters.map((c) => [c.id, []]));
  p.days.forEach((d, dayIndex) => {
    const tm = dayTiming(d, shots, p.settings.defaultShootMin);
    const per = new Map<string, ActorDay>();
    for (const ti of tm.items) {
      if (ti.item.kind !== 'shot') continue;
      for (const cid of links.byShot.get(ti.item.shotId) ?? []) {
        let a = per.get(cid);
        if (!a) per.set(cid, (a = { dayId: d.id, dayIndex, start: timed ? ti.start : null, end: timed ? ti.end : null, shotIds: [] }));
        a.shotIds.push(ti.item.shotId);
        if (timed) a.end = ti.end;
      }
    }
    for (const [cid, a] of per) out.get(cid)?.push(a);
  });
  return out;
}

/* ---------- Scenes ---------- */

/** Scenes in fiction order (first appearance), then scenes without shots. */
export function orderedScenes(p: Pick<Project, 'scenes' | 'shots'>): Scene[] {
  const first = new Map<string, number>();
  p.shots.forEach((s, i) => s.sceneId && !first.has(s.sceneId) && first.set(s.sceneId, i));
  return [...p.scenes].sort((a, b) => (first.get(a.id) ?? Infinity) - (first.get(b.id) ?? Infinity) || compareLabels(a.label, b.label));
}

/** "5.a" -> "5", "12-3" -> "12", "7" -> "7". */
export const sceneKeyOfLabel = (label: string) => label.trim().split(/[.\-/_ ]/)[0] || label.trim();

/** Proposal: group shots without a scene by the prefix of their number. */
export function scenesFromLabels(p: Project): { scenes: Scene[]; assign: Map<string, string>; created: number } {
  const scenes = p.scenes.map((s) => ({ ...s }));
  const assign = new Map<string, string>();
  let created = 0;
  for (const s of p.shots) {
    if (s.sceneId) continue;
    const key = sceneKeyOfLabel(s.label);
    let sc = scenes.find((x) => x.label === key);
    if (!sc) {
      sc = makeScene(key);
      scenes.push(sc);
      created++;
    }
    assign.set(s.id, sc.id);
  }
  return { scenes, assign, created };
}

/** Location of a shot: its own location property, else its scene's. */
export function shotLocation(s: Shot, p: Pick<Project, 'fields' | 'scenes'>): string {
  const f = p.fields.find((x) => x.role === 'location');
  const own = f ? s.values[f.id] : null;
  if (own !== null && own !== undefined && String(own).trim()) return Array.isArray(own) ? own.join(', ') : String(own);
  return p.scenes.find((x) => x.id === s.sceneId)?.location ?? '';
}

export function sceneTitle(sc: Scene | undefined): string {
  if (!sc) return 'Sans scène';
  const head = [sc.intExt, sc.location, sc.time].filter(Boolean).join(' · ');
  return `Scène ${sc.label}${sc.title ? ' : ' + sc.title : ''}${head ? ` (${head})` : ''}`;
}

export interface SceneStats {
  shots: number;
  seconds: number;
  unknownSec: number;
  byStatus: Record<ShotStatus, number>;
}

export function sceneStats(p: Pick<Project, 'shots'>, status: Map<string, ShotStatus>): Map<string | null, SceneStats> {
  const m = new Map<string | null, SceneStats>();
  for (const s of p.shots) {
    let st = m.get(s.sceneId);
    if (!st) m.set(s.sceneId, (st = { shots: 0, seconds: 0, unknownSec: 0, byStatus: { todo: 0, started: 0, done: 0, derushed: 0, skipped: 0 } }));
    st.shots++;
    st.byStatus[status.get(s.id) ?? 'todo']++;
    if (s.skipped) continue;
    if (s.screenSec == null) st.unknownSec++;
    else st.seconds += s.screenSec;
  }
  return m;
}

/** mm:ss, or h:mm:ss beyond an hour. */
export function fmtSec(sec: number): string {
  const t = Math.max(0, Math.round(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
