import { actorSchedule, castLinks, fmtSec } from './cast';
import { computeNumbering, isGoodTake, RATING_LABEL, takeSummary, type Numbering } from './numbering';
import { PROP_STATUS_LABEL } from './props';
import { dayTiming, dayTitle, fmtMin, shotStatus, STATUS_LABEL } from './schedule';
import { matchRush, rushIndex } from './rush';
import type { FieldDef, FieldValue, Project, Shot } from './types';

export function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export function valueText(v: FieldValue | undefined): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'oui' : '';
  return String(v);
}

const fieldByRole = (p: Project, role: FieldDef['role']) => p.fields.find((f) => f.role === role);

/**
 * Metadata for DaVinci Resolve (File > Import Metadata To > Media Pool),
 * one row per recorded file, under its real name once checked in Dérushage
 * (several rows when the device made several files). Untick
 * "match using clip start and end TC" in the import dialog.
 */
export function resolveRows(p: Project, N: Numbering = computeNumbering(p)): string[][] {
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const size = fieldByRole(p, 'shotSize');
  const who = fieldByRole(p, 'characters');
  const scenes = new Map(p.scenes.map((s) => [s.id, s]));
  const real = rushIndex(p).real;
  const rows: string[][] = [['File Name', 'Camera #', 'Scene', 'Shot', 'Take', 'Good Take', 'Keywords', 'Comments', 'Description']];
  for (const ev of p.events) {
    const files = N.files[ev.id];
    if (!files) continue;
    for (const d of p.devices) {
      const f = files[d.id];
      if (!f) continue;
      const found = real[ev.id]?.[d.id];
      if (ev.k === 'take') {
        const first = shots.get(ev.shots[0]);
        const uncertain = !found && N.status[ev.id]?.[d.id] === 'bad';
        for (const name of found ?? [f.name]) rows.push([
          name,
          d.name,
          (first?.sceneId && scenes.get(first.sceneId)?.label) || '',
          first ? 'P' + first.label : '',
          first ? String(N.takeIndex[ev.id][first.id]) : '',
          isGoodTake(ev) ? '1' : '',
          ev.shots.map((id) => 'P' + (shots.get(id)?.label ?? '?')).join(', '),
          takeSummary(ev) + (uncertain ? ' ; numéro de fichier incertain' : ''),
          [first && size && valueText(first.values[size.id]), first && who && valueText(first.values[who.id]), 'carte ' + f.card]
            .filter(Boolean)
            .join(', '),
        ]);
      } else for (const name of found ?? [f.name]) rows.push([name, d.name, '', '', '', '', 'prise vide', 'prise vide', 'carte ' + f.card]);
    }
  }
  return rows;
}

export const resolveCsv = (p: Project) => toCsv(resolveRows(p));

export interface SheetOut {
  name: string;
  rows: (string | number | boolean)[][];
  widths: number[];
}

/** Workbook content for the annotated export (written by src/lib/sheets.ts). */
export function workbookSheets(p: Project): SheetOut[] {
  const N = computeNumbering(p);
  const rush = rushIndex(p);
  /** Files of a take, real names first when known. */
  const namesOf = (evId: string) =>
    p.devices.filter((d) => N.files[evId]?.[d.id]).flatMap((d) => rush.real[evId]?.[d.id] ?? [N.files[evId][d.id].name]);
  const takes = new Map(p.events.flatMap((e) => (e.k === 'take' ? [[e.id, e] as const] : [])));
  const fields = p.fields;
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const plan = new Map<string, string>();
  p.days.forEach((d, i) => {
    const tm = dayTiming(d, shots, p.settings.defaultShootMin);
    tm.items.forEach((ti) => {
      if (ti.item.kind === 'shot')
        plan.set(ti.item.shotId, dayTitle(d, i) + (p.settings.planningMode === 'timed' ? ' ' + fmtMin(ti.start) : ''));
    });
  });
  const takeLines = (s: Shot) =>
    (N.shotTakes[s.id] ?? [])
      .map((id) => {
        const t = takes.get(id)!;
        const names = namesOf(id).join(' / ');
        const sum = takeSummary(t);
        return `${N.takeIndex[id][s.id]}. ${names}${sum ? ' : ' + sum : ''}`;
      })
      .join('\n');
  const goodFiles = (s: Shot) =>
    (N.shotTakes[s.id] ?? [])
      .filter((id) => isGoodTake(takes.get(id)!))
      .flatMap(namesOf)
      .join(', ');

  const sceneLabel = new Map(p.scenes.map((s) => [s.id, s.label]));
  const SHIFT = { '': '', flashback: 'flash-back', flashforward: 'flash-forward' } as const;
  const découpage: SheetOut = {
    name: 'Découpage',
    rows: [
      ['Scène', 'Plan', 'Statut', 'Durée (s)', 'Temporalité', 'Planning', 'Temps de tournage (min)', ...fields.map((f) => f.name), 'Prises', 'Bonnes prises', 'Fichiers réels'],
      ...p.shots.map((s) => [
        (s.sceneId && sceneLabel.get(s.sceneId)) || '',
        s.label,
        STATUS_LABEL[shotStatus(s, N, rush.takes)],
        s.screenSec ?? '',
        SHIFT[s.timeShift ?? ''],
        plan.get(s.id) ?? '',
        s.shootMin ?? '',
        ...fields.map((f) => valueText(s.values[f.id])),
        takeLines(s),
        goodFiles(s),
        (N.shotTakes[s.id] ?? []).flatMap((id) => p.devices.flatMap((d) => rush.real[id]?.[d.id] ?? [])).join(', '),
      ]),
    ],
    widths: [8, 8, 14, 9, 13, 22, 12, ...fields.map((f) => (f.type === 'longtext' ? 50 : 18)), 50, 24, 30],
  };

  const planning: SheetOut = {
    name: 'Planning',
    rows: [['Jour', 'Début', 'Fin', 'Plan', 'Détail']],
    widths: [24, 8, 8, 10, 60],
  };
  const desc = fieldByRole(p, 'description');
  p.days.forEach((d, i) => {
    const tm = dayTiming(d, shots, p.settings.defaultShootMin);
    for (const ti of tm.items) {
      const s = ti.item.kind === 'shot' ? shots.get(ti.item.shotId) : undefined;
      planning.rows.push([
        dayTitle(d, i),
        fmtMin(ti.start),
        fmtMin(ti.end),
        ti.item.kind === 'shot' ? s?.label ?? '?' : '',
        ti.item.kind === 'block' ? ti.item.label : s && desc ? valueText(s.values[desc.id]) : '',
      ]);
    }
  });

  const accessoires: SheetOut = {
    name: 'Accessoires',
    rows: [
      ['Objet', 'Catégorie', 'Statut', 'Qui s’en occupe', 'Provenance', 'Prêté par', 'Rangement', 'Plans', 'Notes'],
      ...p.props.map((x) => [
        x.name,
        x.kind,
        PROP_STATUS_LABEL[x.status],
        x.owner,
        x.source,
        x.lender,
        x.storage,
        x.shotIds.map((id) => shots.get(id)?.label ?? '?').join(', '),
        x.notes,
      ]),
    ],
    widths: [28, 12, 14, 16, 12, 16, 16, 20, 30],
  };

  const journal: SheetOut = {
    name: 'Journal',
    rows: [['Heure', 'Événement', 'Appareil', 'Fichier', 'Plans', 'Note', 'Commentaire', 'Fichier réel']],
    widths: [20, 16, 12, 16, 14, 8, 40, 24],
  };
  const realCell = (ev: string, dev: string) => rush.real[ev]?.[dev]?.join(', ') ?? (rush.lost[ev]?.[dev] ? 'perdu' : '');
  const when = (t: number) => new Date(t).toLocaleString('fr-FR');
  for (const ev of p.events) {
    if (ev.k === 'take') {
      const f = N.files[ev.id] ?? {};
      const devs = p.devices.filter((d) => f[d.id]);
      for (const d of devs.length ? devs : [null])
        journal.rows.push([
          when(ev.t),
          'prise',
          d?.name ?? '',
          d ? f[d.id].name : '',
          ev.shots.map((id) => shots.get(id)?.label ?? '?').join(', '),
          ev.r ? RATING_LABEL[ev.r] : '',
          takeSummary(ev),
          d ? realCell(ev.id, d.id) : '',
        ]);
    } else {
      const d = p.devices.find((x) => x.id === ev.device);
      const label = { extra: 'prise vide', format: 'formatage', set: 'recalage manuel', check: 'recalage' }[ev.k];
      const extra = ev.k === 'check' ? (N.checks[ev.id].ok ? 'conforme' : 'attendu ' + N.checks[ev.id].expected) : '';
      journal.rows.push([
        when(ev.t),
        label,
        d?.name ?? '',
        N.files[ev.id]?.[ev.device]?.name ?? (ev.k === 'check' || ev.k === 'set' ? String(ev.value) : ''),
        '',
        '',
        extra,
        realCell(ev.id, ev.device),
      ]);
    }
  }
  const links = castLinks(p);
  const sched = actorSchedule(p, links);
  const comédiens: SheetOut = {
    name: 'Comédiens',
    rows: [['Personnage', 'Joué par', 'Contact', 'Journée', 'Horaires', 'Plans', 'Costumes']],
    widths: [20, 20, 22, 24, 14, 24, 36],
  };
  for (const c of p.characters) {
    const costumes = c.costumes.map((k) => `${k.name} (${PROP_STATUS_LABEL[k.status]})`).join(', ');
    const days = sched.get(c.id) ?? [];
    if (!days.length) comédiens.rows.push([c.name, c.actor, c.contact, 'non planifié', '', '', costumes]);
    days.forEach((a, i) =>
      comédiens.rows.push([
        i ? '' : c.name,
        i ? '' : c.actor,
        i ? '' : c.contact,
        dayTitle(p.days[a.dayIndex], a.dayIndex),
        a.start !== null && a.end !== null ? `${fmtMin(a.start)}–${fmtMin(a.end)}` : '',
        a.shotIds.map((id) => shots.get(id)?.label ?? '?').join(', '),
        i ? '' : costumes,
      ]),
    );
  }
  const dérushage: SheetOut = {
    name: 'Dérushage',
    rows: [['Appareil', 'Dossier', 'Fichier réel', 'Fichier attendu', 'Plan', 'Prise', 'Note', 'État', 'Commentaire']],
    widths: [14, 20, 26, 18, 10, 8, 8, 34, 40],
  };
  for (const r of p.rushes) {
    const d = p.devices.find((x) => x.id === r.deviceId);
    if (!d) continue;
    for (const row of matchRush(p, r, N).rows) {
      const t = row.ev?.k === 'take' ? row.ev : null;
      dérushage.rows.push([
        d.name,
        r.folder,
        row.file ? [row.file.name, ...row.file.also].join(', ') : '',
        row.expected,
        t ? t.shots.map((id) => shots.get(id)?.label ?? '?').join(', ') : row.ev ? 'prise vide' : '',
        t && t.shots.length ? N.takeIndex[t.id][t.shots[0]] : '',
        t?.r ? RATING_LABEL[t.r] : '',
        row.text ?? (row.state === 'check' ? 'à vérifier' : row.state === 'todo' ? 'à valider' : row.fix === 'ignore' ? 'ignoré' : row.fix === 'lost' ? 'fichier perdu' : row.fix === 'part' ? 'suite de la prise' : 'dérushé'),
        t ? takeSummary(t) : '',
      ]);
    }
  }
  const total = p.shots.filter((s) => !s.skipped).reduce((a, s) => a + (s.screenSec ?? 0), 0);
  découpage.rows.push([], ['', 'Durée totale estimée', '', fmtSec(total)]);
  return [découpage, planning, comédiens, accessoires, journal, ...(p.rushes.length ? [dérushage] : [])];
}
