import { describe, expect, it } from 'vitest';
import { shotListSheet } from '../../src/lib/demo-data';
import { demoProject } from '../../src/lib/demo';
import { actorSchedule, castLinks, extractCharacters, fmtSec, mergeCharacters, orderedScenes, sceneKeyOfLabel, scenesFromLabels, splitCharacters } from '../../src/model/cast';
import { makeProject } from '../../src/model/factory';
import { applyImport, guessMapping } from '../../src/model/importer';
import { assignScene, deleteScene, scheduleShots } from '../../src/model/ops';
import { computeNumbering } from '../../src/model/numbering';
import { fmtMin, shotStatus } from '../../src/model/schedule';
import { layoutTimeline } from '../../src/model/timeline';

const imported = () => {
  const s = shotListSheet();
  return applyImport(makeProject(), s, 0, guessMapping(s, 0, [])).project;
};
const statusOf = (p: ReturnType<typeof imported>) => {
  const N = computeNumbering(p);
  return new Map(p.shots.map((s) => [s.id, shotStatus(s, N, new Set())]));
};

describe('characters', () => {
  it('splits names written on one line', () => {
    expect(splitCharacters('P1 / P2 / P3')).toEqual(['P1', 'P2', 'P3']);
    expect(splitCharacters('Léa\nTom + Zoé')).toEqual(['Léa', 'Tom', 'Zoé']);
  });

  it('extracts characters and links them to shots live', () => {
    const p = imported();
    const { characters, added } = extractCharacters(p);
    expect(added).toBe(2);
    p.characters = characters;
    const links = castLinks(p);
    const lea = characters.find((c) => c.name === 'Léa')!;
    expect(links.byChar.get(lea.id)!.map((id) => p.shots.find((s) => s.id === id)!.label)).toEqual(['1', '2', '4.a', '4.b']);
    expect(links.unknown).toEqual([]);
    expect(extractCharacters(p).added).toBe(0);
  });

  it('merging keeps both spellings linked', () => {
    const p = imported();
    const who = p.fields.find((f) => f.role === 'characters')!;
    p.shots[5].values[who.id] = ['La voisine'];
    p.characters = extractCharacters(p).characters;
    const lea = p.characters.find((c) => c.name === 'Léa')!;
    const voisine = p.characters.find((c) => c.name === 'La voisine')!;
    p.characters = mergeCharacters(p.characters, [lea.id, voisine.id]);
    expect(p.characters.length).toBe(2);
    expect(castLinks(p).byChar.get(lea.id)!.length).toBe(5);
  });

  it('builds each actor’s shooting days with times', () => {
    const p = demoProject();
    const links = castLinks(p);
    const sched = actorSchedule(p, links);
    const tom = p.characters.find((c) => c.name === 'Tom')!;
    const days = sched.get(tom.id)!;
    expect(days.map((d) => d.dayIndex)).toEqual([0, 1]);
    // Day 1 starts at 09:00 with shot 1 (Léa, Tom, 20 min).
    expect([fmtMin(days[0].start!), fmtMin(days[0].end!)]).toEqual(['09:00', '09:20']);
    p.settings.planningMode = 'order';
    expect(actorSchedule(p, links).get(tom.id)![0].start).toBeNull();
  });
});

describe('scenes', () => {
  it('proposes scenes from shot numbers', () => {
    expect(['5.a', '12-3', '7', '3B'].map(sceneKeyOfLabel)).toEqual(['5', '12', '7', '3B']);
    const p = imported();
    for (const s of p.shots) s.sceneId = null;
    p.scenes = [];
    const r = scenesFromLabels(p);
    expect(r.scenes.map((s) => s.label)).toEqual(['1', '2', '3', '4', '5']);
    expect(r.assign.size).toBe(6);
  });

  it('orders scenes by first appearance and cleans up on delete', () => {
    const p = demoProject();
    expect(orderedScenes(p).map((s) => s.label)).toEqual(['1', '2', '3']);
    const s2 = p.scenes.find((s) => s.label === '2')!;
    assignScene(p, [p.shots[0].id], s2.id);
    expect(orderedScenes(p)[0].label).toBe('2');
    deleteScene(p, s2.id);
    expect(p.shots.filter((s) => s.sceneId === s2.id)).toEqual([]);
    expect(p.characters.flatMap((c) => c.costumes.flatMap((k) => k.sceneIds))).not.toContain(s2.id);
  });
});

describe('timeline', () => {
  it('lays shots end to end and splits scenes into runs', () => {
    const p = imported();
    p.shots[2].screenSec = null; // unknown -> placeholder
    p.shots[4].skipped = true;
    const tl = layoutTimeline(p, statusOf(p), 3);
    expect(tl.shots.map((x) => [x.start, x.dur])).toEqual([[0, 6], [6, 3], [9, 3], [12, 4], [16, 2]]);
    expect(tl.unknown).toBe(1);
    expect(tl.skipped).toBe(1);
    expect(tl.total).toBe(18);
    expect(tl.scenes.map((s) => [s.start, s.end])).toEqual([[0, 9], [9, 16], [16, 18]]);
  });

  it('counts seconds by status and marks repeated scene runs', () => {
    const p = imported();
    p.shots[0].done = true;
    const sc1 = p.shots[0].sceneId;
    p.shots[5].sceneId = sc1;
    const tl = layoutTimeline(p, statusOf(p));
    expect(tl.byStatus.done).toBe(6);
    expect(tl.byStatus.todo).toBe(22);
    expect(tl.scenes.at(-1)).toMatchObject({ sceneId: sc1, continued: true });
    scheduleShots(p, p.days[0].id, [p.shots[1].id]);
    expect(fmtSec(75)).toBe('1:15');
    expect(fmtSec(3725)).toBe('1:02:05');
  });
});
