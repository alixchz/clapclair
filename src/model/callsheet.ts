import { actorSchedule, castLinks, sceneTitle, shotLocation } from './cast';
import { valueText } from './exports';
import { keyFields } from './keyfields';
import { PROP_STATUS_LABEL, propsForShots } from './props';
import { dayTiming, fmtDuration, fmtMin } from './schedule';
import type { Character, Project } from './types';

/** Content of a day's call sheet, independent of how it is drawn. */
export interface CallSheet {
  project: string;
  title: string;
  date: string;
  hours: string;
  places: string[];
  info: string;
  cast: { name: string; role: string; call: string; contact: string; detail: string }[];
  plan: { time: string; n: string; head: string; text: string; who: string; block: boolean; quote?: string }[];
  props: { name: string; owner: string; todo: string }[];
  crew: string;
}

export interface CallSheetOptions {
  contacts: boolean;
  props: boolean;
  details: boolean;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const longDate = (iso: string) => {
  const d = new Date(iso + 'T12:00:00');
  return iso && !Number.isNaN(d.getTime()) ? capital(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })) : '';
};
const missing = (status: string) => status === 'todo' || status === 'searching';

export function callSheet(p: Project, dayId: string, opt: CallSheetOptions): CallSheet {
  const index = p.days.findIndex((d) => d.id === dayId);
  const day = p.days[index];
  const timed = p.settings.planningMode === 'timed';
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const scenes = new Map(p.scenes.map((s) => [s.id, s]));
  const chars = new Map(p.characters.map((c) => [c.id, c]));
  const tm = dayTiming(day, shots, p.settings.defaultShootMin);
  const links = castLinks(p);
  const desc = p.fields.find((f) => f.role === 'description');
  const keys = keyFields(p);
  const ids = new Set(day.items.flatMap((i) => (i.kind === 'shot' && shots.has(i.shotId) ? [i.shotId] : [])));
  const sceneIds = new Set([...ids].map((id) => shots.get(id)!.sceneId));

  const sched = actorSchedule(p, links);
  const cast = p.characters
    .flatMap((c) => {
      const a = sched.get(c.id)?.find((x) => x.dayId === dayId);
      if (!a) return [];
      const costumes = c.costumes.filter((k) => k.sceneIds.some((s) => sceneIds.has(s))).map((k) => k.name);
      return [
        {
          at: a.start ?? 0,
          name: c.actor || c.name,
          role: c.actor ? c.name : '',
          call: timed && a.start !== null ? fmtMin(a.start - Math.max(0, day.callLead)) : '',
          contact: opt.contacts ? c.contact : '',
          detail: [`plan${a.shotIds.length > 1 ? 's' : ''} ${a.shotIds.map((id) => shots.get(id)?.label ?? '?').join(', ')}`, costumes.length ? `costume : ${costumes.join(', ')}` : ''].filter(Boolean).join(' · '),
        },
      ];
    })
    .sort((a, b) => a.at - b.at)
    .map(({ at: _, ...c }) => c);

  let scene: string | null | undefined;
  const plan = tm.items.flatMap((ti): CallSheet['plan'] => {
    const time = timed ? fmtMin(ti.start) : '';
    if (ti.item.kind === 'block') return [{ time, n: '', head: '', text: `${ti.item.label}${timed && ti.minutes ? ` (${fmtDuration(ti.minutes)})` : ''}`, who: '', block: true }];
    const s = shots.get(ti.item.shotId);
    if (!s) return [];
    const newScene = s.sceneId !== scene && s.sceneId;
    scene = s.sceneId;
    return [
      {
        time,
        n: s.label,
        head: newScene ? sceneTitle(scenes.get(s.sceneId!)) : '',
        text: [opt.details ? keys.map((f) => valueText(s.values[f.id])).filter(Boolean).join(' · ') : '', desc ? valueText(s.values[desc.id]).replace(/\s+/g, ' ') : ''].filter(Boolean).join(' : '),
        who: (links.byShot.get(s.id) ?? []).map((id) => chars.get(id)?.name).filter(Boolean).join(', '),
        block: false,
      },
    ];
  });

  return {
    project: p.name,
    title: day.label || `Jour ${index + 1}`,
    date: longDate(day.date),
    hours: timed && tm.items.length ? `${fmtMin(tm.items[0].start)} – ${fmtMin(tm.end)}` : '',
    places: [...new Set([...ids].map((id) => shotLocation(shots.get(id)!, p)).filter(Boolean))],
    info: day.info.trim(),
    cast,
    plan,
    props: opt.props
      ? propsForShots(p.props, ids)
          .map((x) => ({ name: x.name, owner: x.owner, todo: missing(x.status) ? PROP_STATUS_LABEL[x.status].toLowerCase() : '' }))
          .sort((a, b) => (a.owner || '~').localeCompare(b.owner || '~', 'fr'))
      : [],
    crew: p.crew.join(', '),
  };
}

/* ---------- One person ---------- */

export interface PersonDay {
  id: string;
  title: string;
  date: string;
  call: string;
  hours: string;
  places: string[];
  info: string;
  costumes: string[];
  bring: string[];
  plan: CallSheet['plan'];
}

/** What one actor needs to know: their days, their times, their shots. */
export interface PersonSheet {
  project: string;
  title: string;
  role: string;
  days: PersonDay[];
}

export interface PersonSheetOptions {
  /** Days to include. */
  days: Set<string>;
  details: boolean;
  lines: boolean;
}

export interface Person {
  /** First character's id. */
  id: string;
  name: string;
  /** An actor can play several characters. */
  characters: Character[];
}

/** Characters grouped by the person playing them; without an actor, a character stands for itself. */
export function people(p: Pick<Project, 'characters'>): Person[] {
  const out: Person[] = [];
  const key = (s: string) => s.trim().toLocaleLowerCase('fr');
  for (const c of p.characters) {
    const same = c.actor.trim() ? out.find((x) => key(x.characters[0].actor) === key(c.actor)) : undefined;
    if (same) same.characters.push(c);
    else out.push({ id: c.id, name: c.actor.trim() || c.name, characters: [c] });
  }
  return out;
}

/** Days on which a person shoots, in planning order. */
export function personDays(p: Project, who: Person): string[] {
  const sched = actorSchedule(p, castLinks(p));
  const ids = new Set(who.characters.flatMap((c) => (sched.get(c.id) ?? []).map((a) => a.dayId)));
  return p.days.filter((d) => ids.has(d.id)).map((d) => d.id);
}

export function personSheet(p: Project, who: Person, opt: PersonSheetOptions): PersonSheet {
  const timed = p.settings.planningMode === 'timed';
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  const scenes = new Map(p.scenes.map((s) => [s.id, s]));
  const chars = new Map(p.characters.map((c) => [c.id, c]));
  const mine = new Set(who.characters.map((c) => c.id));
  const links = castLinks(p);
  const text = (role: string) => {
    const f = p.fields.find((x) => x.role === role);
    return (id: string) => (f ? valueText(shots.get(id)!.values[f.id]) : '');
  };
  const desc = text('description');
  const line = text('dialogue');
  const keys = keyFields(p);
  const names = new Set([who.name, ...who.characters.map((c) => c.name)].map((s) => s.trim().toLocaleLowerCase('fr')));

  const days = p.days.flatMap((day, index): PersonDay[] => {
    if (!opt.days.has(day.id)) return [];
    const items = dayTiming(day, shots, p.settings.defaultShootMin).items.flatMap((ti) =>
      ti.item.kind === 'shot' && shots.has(ti.item.shotId) && (links.byShot.get(ti.item.shotId) ?? []).some((c) => mine.has(c)) ? [{ ...ti, shot: shots.get(ti.item.shotId)! }] : [],
    );
    if (!items.length) return [];
    const ids = new Set(items.map((x) => x.shot.id));
    let scene: string | null | undefined;
    return [
      {
        id: day.id,
        title: day.label || `Jour ${index + 1}`,
        date: longDate(day.date),
        call: timed ? fmtMin(items[0].start - Math.max(0, day.callLead)) : '',
        hours: timed ? `${fmtMin(items[0].start)} – ${fmtMin(items[items.length - 1].end)}` : '',
        places: [...new Set(items.map((x) => shotLocation(x.shot, p)).filter(Boolean))],
        info: day.info.trim(),
        costumes: who.characters.flatMap((c) => {
          const played = new Set(items.filter((x) => links.byShot.get(x.shot.id)?.includes(c.id)).map((x) => x.shot.sceneId));
          return c.costumes
            .filter((k) => k.sceneIds.some((s) => played.has(s)))
            .map((k) => `${k.name}${who.characters.length > 1 ? `, pour ${c.name}` : ''}${missing(k.status) ? ` (${PROP_STATUS_LABEL[k.status].toLowerCase()})` : ''}`);
        }),
        bring: propsForShots(p.props, ids)
          .filter((x) => names.has(x.owner.trim().toLocaleLowerCase('fr')))
          .map((x) => `${x.name}${missing(x.status) ? ` (${PROP_STATUS_LABEL[x.status].toLowerCase()})` : ''}`),
        plan: items.map(({ shot: s, start }) => {
          const newScene = s.sceneId !== scene && s.sceneId;
          scene = s.sceneId;
          const others = (links.byShot.get(s.id) ?? []).filter((id) => !mine.has(id)).map((id) => chars.get(id)?.name).filter(Boolean);
          const head = [opt.details ? keys.map((f) => valueText(s.values[f.id])).filter(Boolean).join(' · ') : '', desc(s.id).replace(/\s+/g, ' ')].filter(Boolean).join(' : ');
          return {
            time: timed ? fmtMin(start) : '',
            n: s.label,
            head: newScene ? sceneTitle(scenes.get(s.sceneId!)) : '',
            text: head,
            quote: opt.lines ? line(s.id).trim() : '',
            who: others.length ? `avec ${others.join(', ')}` : '',
            block: false,
          };
        }),
      },
    ];
  });
  return { project: p.name, title: who.name, role: who.characters.some((c) => c.actor.trim()) ? who.characters.map((c) => c.name).join(', ') : '', days };
}
