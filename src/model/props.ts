import { makeProp } from './factory';
import type { FieldValue, Project, Prop, PropSource, PropStatus } from './types';

export const PROP_STATUS: { id: PropStatus; label: string }[] = [
  { id: 'todo', label: 'À trouver' },
  { id: 'searching', label: 'En cours' },
  { id: 'found', label: 'Trouvé' },
  { id: 'onset', label: 'Sur le tournage' },
  { id: 'returned', label: 'Rendu' },
];
export const PROP_STATUS_LABEL = Object.fromEntries(PROP_STATUS.map((s) => [s.id, s.label])) as Record<PropStatus, string>;

export const PROP_SOURCES: PropSource[] = ['', 'achat', 'prêt', 'location', 'fabrication', 'déjà là'];

/** Borrowed or rented props must be given back after the shoot. */
export const mustReturn = (p: Prop) => p.source === 'prêt' || p.source === 'location';

/** Normalised key used to recognise the same item spelled differently. */
export function propKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s\b/g, ''); // naive plural folding: "gants" ~ "gant"
}

/** Split a shot-list cell into items: one per line, or separated by ";" or ",". */
export function splitItems(v: FieldValue): string[] {
  if (v === null || v === undefined || typeof v === 'boolean') return [];
  const raw = Array.isArray(v) ? v : String(v).split(/\r?\n|;|,(?![^(]*\))/);
  return raw
    .map((x) => String(x).replace(/^\s*[-•*·]\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && !/^[?.\-–—]+$/.test(x));
}

export interface ExtractResult {
  props: Prop[];
  added: number;
  linked: number;
}

/**
 * Create or update props from every property with role "props".
 * Existing props are matched by name or by one of their aliases, so the
 * extraction can be run again after an import without duplicating props
 * that were renamed or merged by hand.
 */
export function extractProps(p: Pick<Project, 'fields' | 'shots' | 'props'>): ExtractResult {
  const propFields = p.fields.filter((f) => f.role === 'props');
  const props = p.props.map((x) => ({ ...x, shotIds: [...x.shotIds], aliases: [...x.aliases] }));
  const byKey = new Map<string, Prop>();
  for (const x of props) {
    byKey.set(propKey(x.name), x);
    for (const a of x.aliases) byKey.set(propKey(a), x);
  }
  let added = 0;
  let linked = 0;
  for (const s of p.shots) {
    for (const f of propFields) {
      for (const item of splitItems(s.values[f.id])) {
        const k = propKey(item);
        if (!k) continue;
        let prop = byKey.get(k);
        if (!prop) {
          prop = makeProp(item.charAt(0).toUpperCase() + item.slice(1), { aliases: [item] });
          props.push(prop);
          byKey.set(k, prop);
          added++;
        } else if (!prop.aliases.some((a) => propKey(a) === k)) prop.aliases.push(item);
        if (!prop.shotIds.includes(s.id)) {
          prop.shotIds.push(s.id);
          linked++;
        }
      }
    }
  }
  return { props, added, linked };
}

/** Merge several props into the first one (shots, aliases and notes are combined). */
export function mergeProps(props: Prop[], ids: string[], name?: string): Prop[] {
  const sel = ids.map((id) => props.find((p) => p.id === id)).filter((p): p is Prop => !!p);
  if (sel.length < 2) return props;
  const [target, ...rest] = sel;
  const merged: Prop = {
    ...target,
    name: name?.trim() || target.name,
    shotIds: [...new Set(sel.flatMap((p) => p.shotIds))],
    aliases: [...new Set(sel.flatMap((p) => [...p.aliases, p.name]))],
    notes: sel.map((p) => p.notes).filter(Boolean).join('\n'),
    owner: target.owner || rest.find((p) => p.owner)?.owner || '',
    storage: target.storage || rest.find((p) => p.storage)?.storage || '',
  };
  const drop = new Set(rest.map((p) => p.id));
  return props.filter((p) => !drop.has(p.id)).map((p) => (p.id === target.id ? merged : p));
}

/** Props needed by a set of shots (for the day checklist). */
export function propsForShots(props: Prop[], shotIds: Set<string>): Prop[] {
  return props.filter((p) => p.shotIds.some((id) => shotIds.has(id)));
}
