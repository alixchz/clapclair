import { expect, it } from 'vitest';
import { demoProject } from '../../src/lib/demo';
import { callSheet, people, personDays, personSheet } from '../../src/model/callsheet';
import { PROP_STATUS_LABEL, propsForShots } from '../../src/model/props';
import { hereNow } from '../../src/model/ops';
import { dayProgress, dayTiming, fmtMin, nowInDay } from '../../src/model/schedule';

const setup = () => {
  const p = demoProject();
  const day = p.days[0];
  day.date = '2026-12-19';
  const shots = new Map(p.shots.map((s) => [s.id, s]));
  return { p, day, tm: () => dayTiming(day, shots, 15) };
};

it('shifts what follows when an item starts late, and keeps the plan', () => {
  const { p, day, tm } = setup();
  expect(tm().items.map((x) => fmtMin(x.start))).toEqual(['09:00', '09:20', '09:25', '09:35']);
  hereNow(p, day.id, day.items[1].id, 9 * 60 + 45);
  expect(tm().items.map((x) => fmtMin(x.start))).toEqual(['09:00', '09:45', '09:50', '10:00']);
  expect(tm()).toMatchObject({ shift: 25, end: 630 });
  // Going back to an earlier item voids the later marks.
  hereNow(p, day.id, day.items[0].id, 9 * 60 + 50);
  expect(Object.keys(day.real)).toEqual([day.items[0].id]);
  expect(tm().shift).toBe(50);
});

it('tells the delay from the first shot not in the can', () => {
  const { day, tm } = setup();
  const over = new Set<string>();
  const at = (m: number) => dayProgress(tm(), m, (id) => over.has(id));
  expect(at(550)).toMatchObject({ index: 0, frac: 0.5, late: 0 });
  expect(at(590)).toMatchObject({ index: 3, late: 30, end: 635 });
  const ids = day.items.flatMap((i) => (i.kind === 'shot' ? [i.shotId] : []));
  over.add(ids[0]).add(ids[1]);
  expect(at(555)).toMatchObject({ late: -10, current: day.items[2].id });
  ids.forEach((i) => over.add(i));
  expect(at(700)).toMatchObject({ index: 4, late: 0, current: null });
  expect(nowInDay(day, tm(), new Date(2026, 11, 19, 9, 10))).toBe(550);
  expect(nowInDay(day, tm(), new Date(2026, 11, 20, 0, 10))).toBeNull();
});

it('follows a night shoot past midnight', () => {
  const { day, tm } = setup();
  day.start = '23:30';
  expect(nowInDay(day, tm(), new Date(2026, 11, 20, 0, 10))).toBe(1450);
});

it('gathers the call sheet of a day', () => {
  const { p, day } = setup();
  p.characters[0].contact = '06 00 00 00 00';
  const s = callSheet(p, day.id, { contacts: false, props: true, details: true });
  expect(s).toMatchObject({ title: 'Cuisine', date: 'Samedi 19 décembre', hours: '09:00 – 10:05', places: ['Cuisine'] });
  expect(s.cast.map((c) => [c.name, c.call, c.contact])).toEqual([['Camille R.', '08:30', ''], ['Hugo B.', '08:30', '']]);
  expect(s.plan.map((x) => x.n || x.text)).toEqual(['1', '5', '2', 'Changement de décor (30 min)']);
  expect(s.props.length).toBeGreaterThan(0);
  expect(callSheet(p, day.id, { contacts: true, props: false, details: true }).cast.some((c) => c.contact)).toBe(true);
});

it('gathers one sheet per person, whatever the number of characters they play', () => {
  const { p, day } = setup();
  const tom = p.characters.find((c) => c.name === 'Tom')!;
  let who = people(p).find((x) => x.name === 'Camille R.')!;
  const opt = { days: new Set([day.id]), details: false, lines: true };
  const s = personSheet(p, who, opt);
  expect(s).toMatchObject({ title: 'Camille R.', role: 'Léa' });
  expect(s.days).toHaveLength(1);
  expect(s.days[0]).toMatchObject({ date: 'Samedi 19 décembre', call: '08:30', costumes: ['Manteau rouge'] });
  // Only the shots she is in, and never herself among the partners.
  const links = callSheet(p, day.id, { contacts: false, props: false, details: false }).cast.find((c) => c.name === 'Camille R.')!;
  expect(links.detail).toContain(s.days[0].plan.map((x) => x.n).join(', '));
  expect(s.days[0].plan.every((x) => !x.who.includes('Léa'))).toBe(true);
  // Same actor for both characters: a single sheet.
  tom.actor = ' camille r. ';
  expect(people(p).filter((x) => x.characters.length === 2)).toHaveLength(1);
  who = people(p).find((x) => x.name === 'Camille R.')!;
  expect(personSheet(p, who, opt)).toMatchObject({ role: 'Léa, Tom' });
  expect(personSheet(p, who, opt).days[0].costumes).toEqual(['Manteau rouge, pour Léa', 'Chemise blanche, pour Tom (à trouver)']);
  expect(personDays(p, who)).toContain(day.id);
  // What they promised to bring.
  const plan = personSheet(p, who, opt).days[0].plan.map((x) => p.shots.find((y) => y.label === x.n)!.id);
  const needed = p.props.find((x) => propsForShots([x], new Set(plan)).length)!;
  expect(personSheet(p, who, opt).days[0].bring).toEqual([]);
  needed.owner = 'camille r.';
  needed.status = 'todo';
  expect(personSheet(p, who, opt).days[0].bring).toEqual([`${needed.name} (${PROP_STATUS_LABEL.todo.toLowerCase()})`]);
});
