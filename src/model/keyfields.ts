import type { FieldDef, Project } from './types';

/** How many properties are shown as the compact summary of a shot. */
export const MAX_KEY_FIELDS = 4;

const AUTO: RegExp[] = [/type de plan|angle/i, /valeur|taille|cadr/i, /mouv|mvmt|cam[ée]ra/i];
const NEVER = new Set(['description', 'dialogue', 'characters', 'props', 'notes']);

/**
 * The few properties that describe the framing of a shot (type, size,
 * camera move...), shown on one line in Tournage, Planning and Timeline.
 * Chosen in Réglages; until then guessed from the property names.
 */
export function keyFields(p: Pick<Project, 'fields' | 'settings'>): FieldDef[] {
  const ids = p.settings.keyFieldIds;
  if (ids) return ids.map((id) => p.fields.find((f) => f.id === id)).filter((f): f is FieldDef => !!f);
  const pool = p.fields.filter((f) => !f.role || !NEVER.has(f.role));
  const out: FieldDef[] = [];
  for (const re of AUTO) {
    const f = pool.find((x) => !out.includes(x) && (re.test(x.name) || (re === AUTO[1] && x.role === 'shotSize')));
    if (f) out.push(f);
  }
  return out;
}
