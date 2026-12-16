import { describe, expect, it } from 'vitest';
import { makeProject } from '../../src/model/factory';
import { applyImport, guessMapping } from '../../src/model/importer';
import { addBlock, addDay, moveItem, scheduleShots } from '../../src/model/ops';
import { extractProps, mergeProps, splitItems } from '../../src/model/props';
import { compareLabels, dayTiming, fmtMin, unscheduledShots } from '../../src/model/schedule';
import { shotListSheet } from '../../src/lib/demo-data';

const imported = () => {
  const s = shotListSheet();
  return applyImport(makeProject(), s, 0, guessMapping(s, 0, [])).project;
};

describe('props', () => {
  it('splits cells into items', () => {
    expect(splitItems('- Pistolet\n• Gants ; Verre, assiette')).toEqual(['Pistolet', 'Gants', 'Verre', 'assiette']);
    expect(splitItems('??')).toEqual([]);
  });

  it('extracts props without duplicates and links shots', () => {
    const p = imported();
    const { props, added } = extractProps(p);
    expect(props.map((x) => x.name).sort((a, b) => a.localeCompare(b, 'fr'))).toEqual(['Gants blancs', 'Téléphone', 'Trousseau de clés', 'Verre de champagne']);
    expect(added).toBe(4);
    const keys = props.find((x) => x.name === 'Trousseau de clés')!;
    expect(keys.shotIds.length).toBe(4);
    // Running it again changes nothing.
    p.props = props;
    expect(extractProps(p).added).toBe(0);
  });

  it('merges props and remembers aliases', () => {
    const p = imported();
    p.props = extractProps(p).props;
    const a = p.props.find((x) => x.name === 'Gants blancs')!;
    const b = p.props.find((x) => x.name === 'Verre de champagne')!;
    p.props = mergeProps(p.props, [a.id, b.id], 'Service à champagne');
    expect(p.props.length).toBe(3);
    expect(extractProps(p).added).toBe(0);
  });
});

describe('planning', () => {
  it('sorts labels naturally', () => {
    expect(['10', '2', '4.b', '4.a', '1'].sort(compareLabels)).toEqual(['1', '2', '4.a', '4.b', '10']);
  });

  it('computes start times with default durations and blocks', () => {
    const p = imported();
    p.settings.defaultShootMin = 12;
    const day = p.days[0];
    day.start = '08:30';
    day.end = '09:30';
    scheduleShots(p, day.id, [p.shots[0].id, p.shots[3].id]);
    addBlock(p, day.id, 'Pause', 30);
    const tm = dayTiming(day, new Map(p.shots.map((s) => [s.id, s])), p.settings.defaultShootMin);
    expect(tm.items.map((i) => fmtMin(i.start))).toEqual(['08:30', '08:50', '09:02']);
    expect(tm.overflow).toBe(2);
    expect(unscheduledShots(p).length).toBe(4);
  });

  it('moves items within and across days', () => {
    const p = imported();
    const d1 = p.days[0];
    const d2 = addDay(p);
    scheduleShots(p, d1.id, p.shots.slice(0, 3).map((s) => s.id));
    const [a, b, c] = d1.items;
    moveItem(p, a.id, d1.id, 3);
    expect(d1.items.map((i) => i.id)).toEqual([b.id, c.id, a.id]);
    moveItem(p, c.id, d2.id, 0);
    expect(d2.items.map((i) => i.id)).toEqual([c.id]);
    scheduleShots(p, d1.id, [p.shots[2].id], 0);
    expect(d2.items.length).toBe(0);
    expect(d1.items.length).toBe(3);
  });
});
