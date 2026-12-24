import { actorSchedule, castLinks, sceneTitle, shotLocation } from './cast';
import { valueText } from './exports';
import { keyFields } from './keyfields';
import { PROP_STATUS_LABEL, propsForShots } from './props';
import { dayTiming, fmtDuration, fmtMin } from './schedule';
import type { Project } from './types';

/** Content of a day's call sheet, independent of how it is drawn. */
export interface CallSheet {
  project: string;
  title: string;
  date: string;
  hours: string;
  places: string[];
  info: string;
  cast: { name: string; role: string; call: string; contact: string; detail: string }[];
  plan: { time: string; n: string; head: string; text: string; who: string; block: boolean }[];
  props: { name: string; owner: string; todo: string }[];
  crew: string;
}

export interface CallSheetOptions {
  contacts: boolean;
  props: boolean;
  details: boolean;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
  const date = day.date ? new Date(day.date + 'T12:00:00') : null;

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
    date: date && !Number.isNaN(date.getTime()) ? capital(date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })) : '',
    hours: timed && tm.items.length ? `${fmtMin(tm.items[0].start)} – ${fmtMin(tm.end)}` : '',
    places: [...new Set([...ids].map((id) => shotLocation(shots.get(id)!, p)).filter(Boolean))],
    info: day.info.trim(),
    cast,
    plan,
    props: opt.props
      ? propsForShots(p.props, ids)
          .map((x) => ({ name: x.name, owner: x.owner, todo: x.status === 'todo' || x.status === 'searching' ? PROP_STATUS_LABEL[x.status].toLowerCase() : '' }))
          .sort((a, b) => (a.owner || '~').localeCompare(b.owner || '~', 'fr'))
      : [],
    crew: p.crew.join(', '),
  };
}
