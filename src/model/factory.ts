import {
  SCHEMA_VERSION,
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
  return { id: uid(), name, prefix: 'C', digits: 4, ext: '.MP4', start: 1, fmt: 'reset', reset: 1, ...over };
}

export function makeShot(label: string, over: Partial<Shot> = {}): Shot {
  return { id: uid(), label, values: {}, shootMin: null, done: false, skipped: false, ...over };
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
  return { id: uid(), date: '', label: '', start: '09:00', end: '19:00', items: [], ...over };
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
    props: [],
    crew: [],
    days: [makeDay({ label: 'Jour 1' })],
    devices: [cam],
    events: [],
    tags: [...DEFAULT_TAGS],
    settings: {
      defaultShootMin: 15,
      planningMode: 'timed',
      rolling: { [cam.id]: true },
      currentDayId: null,
      currentShotId: null,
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
    props: p.props ?? [],
    crew: p.crew ?? [],
    days: p.days?.length ? p.days : base.days,
    devices: p.devices?.length ? p.devices : base.devices,
    tags: p.tags ?? base.tags,
    settings: { ...base.settings, ...(p.settings ?? {}) },
  } as Project;
  out.shots = out.shots.map((s) => ({ ...makeShot(s.label), ...s, values: s.values ?? {} }));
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
