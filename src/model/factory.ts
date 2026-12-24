import {
  SCHEMA_VERSION,
  type Character,
  type Costume,
  type Scene,
  type Device,
  type FieldDef,
  type Project,
  type ProjectMeta,
  type Prop,
  type ShootDay,
  type Shot,
} from './types';

export function uid(): string {
  const r = globalThis.crypto?.randomUUID?.();
  if (r) return r.replace(/-/g, '').slice(0, 12);
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function makeDevice(name: string, over: Partial<Device> = {}): Device {
  return { id: uid(), name, prefix: 'C', digits: 4, ext: '.MP4', start: 1, fmt: 'reset', reset: 1, naming: 'counter', tsFormat: 'JJMMAA_HHMMSS', clockOffset: 0, ...over };
}

export function makeShot(label: string, over: Partial<Shot> = {}): Shot {
  return { id: uid(), label, values: {}, shootMin: null, done: false, skipped: false, sceneId: null, screenSec: null, timeShift: '', ...over };
}

export function makeScene(label: string, over: Partial<Scene> = {}): Scene {
  return { id: uid(), label, title: '', intExt: '', time: '', location: '', summary: '', ...over };
}

export function makeCharacter(name: string, over: Partial<Character> = {}): Character {
  return { id: uid(), name, actor: '', contact: '', notes: '', aliases: [], costumes: [], ...over };
}

export function makeCostume(name: string, over: Partial<Costume> = {}): Costume {
  return { id: uid(), name, status: 'todo', sceneIds: [], notes: '', ...over };
}

export function makeProp(name: string, over: Partial<Prop> = {}): Prop {
  return {
    id: uid(),
    name,
    kind: 'accessoire',
    shotIds: [],
    owner: '',
    source: '',
    lender: '',
    status: 'todo',
    storage: '',
    notes: '',
    aliases: [],
    ...over,
  };
}

export function makeDay(over: Partial<ShootDay> = {}): ShootDay {
  return { id: uid(), date: '', label: '', start: '09:00', end: '19:00', items: [], real: {}, info: '', callLead: 30, ...over };
}

export function makeField(name: string, over: Partial<FieldDef> = {}): FieldDef {
  return { id: uid(), name, type: 'text', ...over };
}

export const DEFAULT_TAGS = ['doublée', 'son seul', 'perche', 'placement', 'réplique', 'rires', 'trop lent'];

export function makeProject(name = 'Nouveau tournage'): Project {
  const cam = makeDevice('Cam A');
  const now = Date.now();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: uid(),
    name,
    createdAt: now,
    updatedAt: now,
    fields: [
      makeField('Type de plan', { type: 'select', role: 'shotSize', options: [] }),
      makeField('Sur qui', { type: 'list', role: 'characters' }),
      makeField('Action', { type: 'longtext', role: 'description' }),
      makeField('Réplique', { type: 'longtext', role: 'dialogue' }),
    ],
    shots: [],
    scenes: [],
    characters: [],
    props: [],
    crew: [],
    days: [makeDay({ label: 'Jour 1' })],
    devices: [cam],
    events: [],
    rushes: [],
    tags: [...DEFAULT_TAGS],
    settings: {
      defaultShootMin: 15,
      planningMode: 'timed',
      rolling: { [cam.id]: true },
      currentDayId: null,
      currentShotId: null,
      keyFieldIds: null,
    },
  };
}

/** Bring a project loaded from storage or a backup file up to the current schema. */
export function migrate(raw: unknown): Project {
  if (!raw || typeof raw !== 'object') throw new Error('Fichier non reconnu');
  const p = raw as Partial<Project> & Record<string, unknown>;
  if (!Array.isArray(p.shots) || !Array.isArray(p.events)) throw new Error('Ce fichier n’est pas un tournage ClapClair');
  const base = makeProject(String(p.name ?? 'Tournage'));
  const out: Project = {
    ...base,
    ...p,
    schemaVersion: SCHEMA_VERSION,
    fields: p.fields ?? base.fields,
    scenes: p.scenes ?? [],
    characters: p.characters ?? [],
    props: p.props ?? [],
    crew: p.crew ?? [],
    rushes: p.rushes ?? [],
    days: p.days?.length ? p.days.map((d) => makeDay(d)) : base.days,
    devices: p.devices?.length ? p.devices.map((d) => makeDevice(d.name, d)) : base.devices,
    tags: p.tags ?? base.tags,
    settings: { ...base.settings, ...(p.settings ?? {}) },
  } as Project;
  out.shots = out.shots.map((s) => ({ ...makeShot(s.label), ...s, values: s.values ?? {} }));
  // v1 -> v2: the screen duration was a custom property with role "screenSeconds".
  const legacy = out.fields.find((f) => (f.role as string) === 'screenSeconds');
  if (legacy) {
    for (const s of out.shots) {
      const v = s.values[legacy.id];
      if (s.screenSec == null && typeof v === 'number') s.screenSec = v;
      delete s.values[legacy.id];
    }
    out.fields = out.fields.filter((f) => f !== legacy);
  }
  return out;
}

export function metaOf(p: Project): ProjectMeta {
  return {
    id: p.id,
    name: p.name,
    updatedAt: p.updatedAt,
    shots: p.shots.length,
    takes: p.events.filter((e) => e.k === 'take').length,
  };
}
