import { makeField, makeScene, makeShot } from './factory';
import { propKey } from './props';
import type { FieldDef, FieldRole, FieldType, FieldValue, Project, Scene, Shot } from './types';

/**
 * Shot-list import. Works on a plain grid of cells so that xlsx and csv
 * readers (src/lib/sheets.ts) and tests share the same logic.
 */

export type Cell = string | number | boolean | Date | null;

export interface SheetData {
  name: string;
  rows: Cell[][];
}

export type ColumnTarget =
  | { kind: 'ignore' }
  | { kind: 'label' }
  | { kind: 'shootMin' }
  | { kind: 'screenSec' }
  | { kind: 'scene' }
  | { kind: 'done' }
  | { kind: 'field'; fieldId: string }
  | { kind: 'new'; name: string; type: FieldType; role?: FieldRole };

export interface ColumnMapping {
  col: number;
  header: string;
  /** A few non-empty values, for the mapping screen. */
  samples: string[];
  filled: number;
  target: ColumnTarget;
}

export const FIELD_TYPES: { id: FieldType; label: string }[] = [
  { id: 'text', label: 'Texte court' },
  { id: 'longtext', label: 'Texte long' },
  { id: 'number', label: 'Nombre' },
  { id: 'select', label: 'Choix unique' },
  { id: 'multiselect', label: 'Choix multiples' },
  { id: 'list', label: 'Liste (une ligne par élément)' },
  { id: 'checkbox', label: 'Case à cocher' },
];

export const FIELD_ROLES: { id: FieldRole; label: string; hint: string }[] = [
  { id: 'description', label: 'Action', hint: 'affichée en grand pendant le tournage' },
  { id: 'dialogue', label: 'Réplique', hint: 'affichée en grand pendant le tournage' },
  { id: 'characters', label: 'Personnages', hint: 'qui est dans le plan' },
  { id: 'props', label: 'Accessoires', hint: 'alimente la vue Accessoires' },
  { id: 'location', label: 'Lieu / décor', hint: 'pour regrouper les plans au planning' },
  { id: 'shotSize', label: 'Valeur de plan', hint: 'large, serré…' },
  { id: 'notes', label: 'Commentaire', hint: '' },
];

export function cellText(c: Cell | undefined): string {
  if (c === null || c === undefined) return '';
  if (typeof c === 'number') return Number.isInteger(c) ? String(c) : String(+c.toFixed(4));
  if (typeof c === 'boolean') return c ? 'TRUE' : 'FALSE';
  if (c instanceof Date) return Number.isNaN(c.getTime()) ? '' : c.toISOString().slice(0, 10);
  return String(c).trim();
}

const isEmpty = (c: Cell | undefined) => cellText(c) === '';

/** Header row: the early row with the most text cells. */
export function detectHeaderRow(rows: Cell[][]): number {
  let best = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(12, rows.length); i++) {
    const score = rows[i].filter((c) => typeof c === 'string' && c.trim() && !/^\d+([.,]\d+)?$/.test(c.trim())).length;
    if (score > bestScore + 1 || (bestScore < 2 && score > bestScore)) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

const RE = {
  label: /^(n°|no\.?|#|num(é|e)ro|num)?\s*(du\s+|de\s+)?plan\s*(n°|#)?$/i,
  shootMin: /(dur[ée]e|temps).*(tournage|tourner|mise en place)|tournage.*(min)/i,
  screen: /dur[ée]e/i,
  scene: /^(n°\s*|num(é|e)ro\s*(de\s+)?(la\s+)?)?(sc[eè]ne|s[ée]q(uence)?\.?)(\s*n°)?$/i,
  done: /^(fait|tourn[ée]|ok|dans la bo[iî]te|done|✓|x)$/i,
  takes: /^prise|^take|note du monteur|^rush/i,
  description: /action|ce qu.il se passe|description|descriptif|situation/i,
  dialogue: /r[ée]plique|dialogue|texte|r[ée]plique/i,
  characters: /personnage|sur qui|perso|acteur|com[ée]dien|casting|r[ôo]le/i,
  props: /accessoire|props|objet|costume/i,
  location: /lieu|d[ée]cor|location|pi[eè]ce|endroit/i,
  shotSize: /valeur|type de plan|cadr|taille|^plan$/i,
  notes: /comment|remarque|^notes?$/i,
};

export function guessRole(header: string): FieldRole | undefined {
  const h = header.trim();
  if (RE.props.test(h)) return 'props';
  if (RE.characters.test(h)) return 'characters';
  if (RE.dialogue.test(h)) return 'dialogue';
  if (RE.description.test(h)) return 'description';
  if (RE.location.test(h)) return 'location';
  if (RE.shotSize.test(h)) return 'shotSize';
  if (RE.notes.test(h)) return 'notes';
  return undefined;
}

export function guessType(values: Cell[], role?: FieldRole): FieldType {
  const v = values.filter((c) => !isEmpty(c));
  if (role === 'props' || role === 'characters') return 'list';
  if (role === 'description' || role === 'dialogue' || role === 'notes') return 'longtext';
  if (!v.length) return 'text';
  if (v.filter((c) => typeof c === 'number' || /^-?\d+([.,]\d+)?$/.test(cellText(c))).length >= 0.8 * v.length)
    return 'number';
  if (v.every((c) => typeof c === 'boolean' || /^(true|false|vrai|faux)$/i.test(cellText(c)))) return 'checkbox';
  const texts = v.map(cellText);
  if (texts.some((t) => t.includes('\n'))) return 'longtext';
  const avg = texts.reduce((a, t) => a + t.length, 0) / texts.length;
  const distinct = new Set(texts.map((t) => t.toLowerCase())).size;
  // Values that come back often ("Fixe", "Travelling avant") are choices, even when a bit long.
  if (texts.length >= 3 && avg <= 80 && distinct <= Math.max(8, Math.ceil(texts.length * 0.4))) return 'select';
  if (avg > 40) return 'longtext';
  return 'text';
}

/** Properties an import builds on: none for a project without shots. */
export function importBaseFields(project: Pick<Project, 'shots' | 'fields'>): FieldDef[] {
  return project.shots.length ? project.fields : [];
}

export function guessMapping(sheet: SheetData, headerRow: number, fields: FieldDef[]): ColumnMapping[] {
  const head = sheet.rows[headerRow] ?? [];
  const body = sheet.rows.slice(headerRow + 1);
  const ncol = Math.max(head.length, ...body.slice(0, 200).map((r) => r.length));
  const out: ColumnMapping[] = [];
  let labelTaken = false;
  for (let col = 0; col < ncol; col++) {
    const header = cellText(head[col]);
    const values = body.map((r) => r[col] ?? null);
    const nonEmpty = values.filter((c) => !isEmpty(c));
    const samples = [...new Set(nonEmpty.map(cellText))].slice(0, 4);
    const base = { col, header, samples, filled: nonEmpty.length };
    let target: ColumnTarget = { kind: 'ignore' };
    const boolish = nonEmpty.length >= 3 && nonEmpty.filter((c) => typeof c === 'boolean').length >= 0.8 * nonEmpty.length;
    const existing = header ? fields.find((f) => propKey(f.name) === propKey(header)) : undefined;
    if (!nonEmpty.length) target = { kind: 'ignore' };
    else if (!labelTaken && RE.label.test(header)) {
      target = { kind: 'label' };
      labelTaken = true;
    } else if (RE.shootMin.test(header)) target = { kind: 'shootMin' };
    else if (RE.scene.test(header) && !out.some((m) => m.target.kind === 'scene')) target = { kind: 'scene' };
    else if (RE.screen.test(header) && !out.some((m) => m.target.kind === 'screenSec')) target = { kind: 'screenSec' };
    else if (RE.done.test(header) || (!header && boolish)) target = { kind: 'done' };
    else if (RE.takes.test(header)) target = { kind: 'ignore' };
    else if (existing) target = { kind: 'field', fieldId: existing.id };
    else {
      const role = guessRole(header);
      const roleTaken = role && (fields.some((f) => f.role === role) || out.some((m) => m.target.kind === 'new' && m.target.role === role));
      target = {
        kind: 'new',
        name: header || `Colonne ${col + 1}`,
        type: guessType(values, role),
        role: roleTaken && role !== 'notes' ? undefined : role,
      };
      if (roleTaken) {
        const f = fields.find((x) => x.role === role);
        if (f && propKey(f.name) === propKey(header)) target = { kind: 'field', fieldId: f.id };
      }
    }
    out.push({ ...base, target });
  }
  // No column looks like a shot number: use the first filled column.
  if (!out.some((m) => m.target.kind === 'label')) {
    const first = out.find((m) => m.filled > 0);
    if (first) first.target = { kind: 'label' };
  }
  return out;
}

export function convertValue(c: Cell | undefined, type: FieldType): FieldValue {
  const t = cellText(c);
  switch (type) {
    case 'number': {
      if (typeof c === 'number') return c;
      const n = Number(t.replace(',', '.').replace(/[^\d.-]/g, ''));
      return t && Number.isFinite(n) ? n : null;
    }
    case 'checkbox':
      return c === true || /^(true|vrai|x|oui|yes|1|✓)$/i.test(t);
    case 'list':
    case 'multiselect':
      return t ? t.split(/\r?\n|;/).map((x) => x.trim()).filter(Boolean) : [];
    default:
      return t || null;
  }
}

export interface ImportStats {
  added: number;
  updated: number;
  kept: number;
  removed: number;
  newFields: number;
  newScenes: number;
}

/**
 * Apply a mapping to a project. The sheet becomes the new fiction order.
 * Shots already in the project are matched by label so their takes,
 * schedule and props survive a re-import. Shots missing from the sheet are
 * kept at the end if they already have takes or a place in the planning.
 */
export function applyImport(
  project: Project,
  sheet: SheetData,
  headerRow: number,
  mapping: ColumnMapping[],
): { project: Project; stats: ImportStats } {
  // An empty project's placeholder properties give way to the sheet's columns.
  const fields: FieldDef[] = importBaseFields(project).map((f) => ({ ...f, options: f.options ? [...f.options] : undefined }));
  const colField = new Map<number, FieldDef>();
  let newFields = 0;
  let labelCol = -1;
  let minCol = -1;
  let doneCol = -1;
  let secCol = -1;
  let sceneCol = -1;
  for (const m of mapping) {
    const t = m.target;
    if (t.kind === 'label') labelCol = m.col;
    else if (t.kind === 'shootMin') minCol = m.col;
    else if (t.kind === 'screenSec') secCol = m.col;
    else if (t.kind === 'scene') sceneCol = m.col;
    else if (t.kind === 'done') doneCol = m.col;
    else if (t.kind === 'field') {
      const f = fields.find((x) => x.id === t.fieldId);
      if (f) colField.set(m.col, f);
    } else if (t.kind === 'new') {
      const f = makeField(t.name.trim() || m.header || `Colonne ${m.col + 1}`, { type: t.type, role: t.role });
      if (t.role) for (const o of fields) if (o.role === t.role) delete o.role;
      if (t.type === 'select' || t.type === 'multiselect') f.options = [];
      fields.push(f);
      colField.set(m.col, f);
      newFields++;
    }
  }

  const scenes: Scene[] = project.scenes.map((x) => ({ ...x }));
  let newScenes = 0;
  // A blank scene cell means "same scene as above" (merged cells, sparse sheets).
  let lastScene: string | null = null;
  const sceneFor = (label: string): string => {
    let sc = scenes.find((x) => x.label === label);
    if (!sc) {
      sc = makeScene(label);
      scenes.push(sc);
      newScenes++;
    }
    return sc.id;
  };

  const pool = [...project.shots];
  const used = new Set<string>();
  const next: Shot[] = [];
  let added = 0;
  let updated = 0;
  const rows = sheet.rows.slice(headerRow + 1);
  rows.forEach((r, i) => {
    const mapped = mapping.filter((m) => m.target.kind !== 'ignore');
    if (mapped.every((m) => isEmpty(r[m.col]))) return;
    const label = labelCol >= 0 ? cellText(r[labelCol]) || `?${i + 1}` : String(next.length + 1);
    const values: Record<string, FieldValue> = {};
    for (const [col, f] of colField) {
      const v = convertValue(r[col], f.type);
      values[f.id] = v;
      if ((f.type === 'select' || f.type === 'multiselect') && v !== null) {
        for (const o of Array.isArray(v) ? v : [String(v)]) if (o && !f.options!.includes(o)) f.options!.push(o);
      }
    }
    const shootMin = minCol >= 0 ? (convertValue(r[minCol], 'number') as number | null) : null;
    const done = doneCol >= 0 ? (convertValue(r[doneCol], 'checkbox') as boolean) : false;
    const screenSec = secCol >= 0 ? (convertValue(r[secCol], 'number') as number | null) : null;
    let sceneId: string | null = null;
    if (sceneCol >= 0) {
      const sl = cellText(r[sceneCol]);
      sceneId = sl ? sceneFor(sl) : lastScene;
      lastScene = sceneId;
    }
    const ex = pool.find((s) => s.label === label && !used.has(s.id));
    if (ex) {
      used.add(ex.id);
      updated++;
      next.push({
        ...ex,
        values: { ...ex.values, ...values },
        shootMin: shootMin ?? ex.shootMin,
        screenSec: screenSec ?? ex.screenSec,
        sceneId: sceneCol >= 0 ? sceneId ?? ex.sceneId : ex.sceneId,
        done: ex.done || done,
      });
    } else {
      added++;
      next.push(makeShot(label, { values, shootMin, done, screenSec, sceneId }));
    }
  });

  const takeShots = new Set(project.events.flatMap((e) => (e.k === 'take' ? e.shots : [])));
  const planned = new Set(project.days.flatMap((d) => d.items.flatMap((it) => (it.kind === 'shot' ? [it.shotId] : []))));
  let kept = 0;
  let removed = 0;
  for (const s of pool) {
    if (used.has(s.id)) continue;
    if (takeShots.has(s.id) || planned.has(s.id)) {
      next.push(s);
      kept++;
    } else removed++;
  }
  const ids = new Set(next.map((s) => s.id));
  return {
    project: {
      ...project,
      fields,
      scenes,
      shots: next,
      props: project.props.map((p) => ({ ...p, shotIds: p.shotIds.filter((id) => ids.has(id)) })),
    },
    stats: { added, updated, kept, removed, newFields, newScenes },
  };
}
