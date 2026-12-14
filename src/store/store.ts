import { create } from 'zustand';
import { del, get, set } from 'idb-keyval';
import { makeProject, metaOf, migrate, uid } from '../model/factory';
import type { Project, ProjectMeta } from '../model/types';

/**
 * Local-first storage: every project lives in IndexedDB on this device.
 * Nothing leaves the browser unless the user exports a file.
 */

const INDEX = 'clapclair:index';
const key = (id: string) => `clapclair:project:${id}`;
const UNDO_LIMIT = 60;

const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('clapclair') : null;

interface Toast {
  id: number;
  msg: string;
}

export interface UpdateOptions {
  /** false for UI state (selection, current shot) that should not be undone. */
  undo?: boolean;
}

interface State {
  ready: boolean;
  metas: ProjectMeta[];
  project: Project | null;
  past: string[];
  future: string[];
  toast: Toast | null;
  init(): Promise<void>;
  open(id: string): Promise<boolean>;
  close(): void;
  create(name?: string, project?: Project): Promise<string>;
  remove(id: string): Promise<void>;
  duplicate(id: string): Promise<string | null>;
  importBackup(raw: unknown): Promise<string>;
  /** Mutate a copy of the current project. */
  update(fn: (draft: Project) => void, opts?: UpdateOptions): void;
  replace(p: Project): void;
  undo(): void;
  redo(): void;
  notify(msg: string): void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pending: Project | null = null;

async function flush() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const p = pending;
  pending = null;
  if (!p) return;
  await set(key(p.id), p);
  const metas: ProjectMeta[] = (await get(INDEX)) ?? [];
  const m = metaOf(p);
  const i = metas.findIndex((x) => x.id === p.id);
  if (i >= 0) metas[i] = m;
  else metas.push(m);
  await set(INDEX, metas);
  useStore.setState({ metas: [...metas] });
  channel?.postMessage({ id: p.id, updatedAt: p.updatedAt });
}

function scheduleSave(p: Project) {
  pending = p;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flush(), 300);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
}

let toastSeq = 0;

export const useStore = create<State>((setState, getState) => ({
  ready: false,
  metas: [],
  project: null,
  past: [],
  future: [],
  toast: null,

  async init() {
    const metas: ProjectMeta[] = (await get(INDEX)) ?? [];
    setState({ metas, ready: true });
    // Ask the browser not to evict our data under storage pressure.
    void navigator.storage?.persist?.().catch(() => undefined);
  },

  async open(id) {
    if (getState().project?.id === id) return true;
    await flush();
    const raw = await get(key(id));
    if (!raw) return false;
    setState({ project: migrate(raw), past: [], future: [] });
    return true;
  },

  close() {
    void flush();
    setState({ project: null, past: [], future: [] });
  },

  async create(name, project) {
    const p = project ?? makeProject(name);
    if (name) p.name = name;
    pending = p;
    await flush();
    return p.id;
  },

  async remove(id) {
    if (pending?.id === id) pending = null;
    await del(key(id));
    const metas = ((await get(INDEX)) ?? []).filter((m: ProjectMeta) => m.id !== id);
    await set(INDEX, metas);
    setState({ metas, ...(getState().project?.id === id ? { project: null } : {}) });
  },

  async duplicate(id) {
    await flush();
    const raw = await get(key(id));
    if (!raw) return null;
    const p = migrate(structuredClone(raw));
    p.id = uid();
    p.name = p.name + ' (copie)';
    p.createdAt = p.updatedAt = Date.now();
    return getState().create(undefined, p);
  },

  async importBackup(raw) {
    const obj = raw as { app?: string; project?: unknown; state?: unknown };
    const p = migrate(obj.project ?? obj.state ?? raw);
    const metas: ProjectMeta[] = (await get(INDEX)) ?? [];
    if (metas.some((m) => m.id === p.id)) p.id = uid();
    return getState().create(undefined, p);
  },

  update(fn, opts) {
    const cur = getState().project;
    if (!cur) return;
    const draft = structuredClone(cur);
    fn(draft);
    draft.updatedAt = Date.now();
    const undoable = opts?.undo !== false;
    setState((s) => ({
      project: draft,
      past: undoable ? [...s.past.slice(-UNDO_LIMIT + 1), JSON.stringify(cur)] : s.past,
      future: undoable ? [] : s.future,
    }));
    scheduleSave(draft);
  },

  replace(p) {
    const cur = getState().project;
    setState((s) => ({ project: p, past: cur ? [...s.past, JSON.stringify(cur)].slice(-UNDO_LIMIT) : s.past, future: [] }));
    scheduleSave(p);
  },

  undo() {
    const { past, project } = getState();
    if (!past.length || !project) return getState().notify('Rien à annuler');
    const prev = JSON.parse(past[past.length - 1]) as Project;
    // Keep UI-only state (current day/shot) from the present.
    prev.settings.currentDayId = project.settings.currentDayId;
    prev.settings.currentShotId = project.settings.currentShotId;
    setState({ project: prev, past: past.slice(0, -1), future: [...getState().future, JSON.stringify(project)] });
    scheduleSave(prev);
  },

  redo() {
    const { future, project } = getState();
    if (!future.length || !project) return;
    const nxt = JSON.parse(future[future.length - 1]) as Project;
    setState({ project: nxt, future: future.slice(0, -1), past: [...getState().past, JSON.stringify(project)] });
    scheduleSave(nxt);
  },

  notify(msg) {
    const id = ++toastSeq;
    setState({ toast: { id, msg } });
    setTimeout(() => {
      if (getState().toast?.id === id) setState({ toast: null });
    }, 2800);
  },
}));

// Another tab saved the project open here: reload it (last writer wins).
channel?.addEventListener('message', async (e: MessageEvent<{ id: string; updatedAt: number }>) => {
  const { project } = useStore.getState();
  const metas: ProjectMeta[] = (await get(INDEX)) ?? [];
  useStore.setState({ metas });
  if (project && project.id === e.data.id && e.data.updatedAt > project.updatedAt && !pending) {
    const raw = await get(key(project.id));
    if (raw) useStore.setState({ project: migrate(raw) });
  }
});

/** Shortcut for components: current project, asserted present. */
export function useProject(): Project {
  const p = useStore((s) => s.project);
  if (!p) throw new Error('No project open');
  return p;
}

export const flushNow = flush;
