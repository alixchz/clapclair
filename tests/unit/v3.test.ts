import { describe, expect, it } from 'vitest';
import { demoProject } from '../../src/lib/demo';
import { makeDevice, makeField } from '../../src/model/factory';
import { keyFields } from '../../src/model/keyfields';
import { computeNumbering } from '../../src/model/numbering';
import { addDeviceEvent, insertShotAfter, launchTake, moveItems, nextLabel } from '../../src/model/ops';

describe('key properties', () => {
  it('guesses type, size and camera move from the property names', () => {
    const p = demoProject();
    p.fields.push(makeField('Type de plan'), makeField('Mvmt caméra'));
    expect(keyFields(p).map((f) => f.name)).toEqual(['Type de plan', 'Valeur', 'Mvmt caméra']);
    p.settings.keyFieldIds = [p.fields.find((f) => f.name === 'Mvmt caméra')!.id, 'gone'];
    expect(keyFields(p).map((f) => f.name)).toEqual(['Mvmt caméra']);
  });
});

describe('planning', () => {
  it('moves several items at once, across days, keeping their order', () => {
    const p = demoProject();
    const [d1, d2] = p.days;
    const ids1 = d1.items.map((i) => i.id); // 1, 5, 2, block
    const ids2 = d2.items.map((i) => i.id); // 3, 4.a
    moveItems(p, [ids2[1], ids1[0]], d1.id, 3);
    // Selected items keep their plan order: 1 (day 1) before 4.a (day 2).
    expect(d1.items.map((i) => i.id)).toEqual([ids1[1], ids1[2], ids1[0], ids2[1], ids1[3]]);
    expect(d2.items.map((i) => i.id)).toEqual([ids2[0]]);
    moveItems(p, [ids1[0], ids2[1]], d2.id, 0);
    expect(d2.items.map((i) => i.id)).toEqual([ids1[0], ids2[1], ids2[0]]);
  });
});

describe('breakdown', () => {
  it('labels an inserted shot after its neighbour', () => {
    expect(nextLabel('5', [])).toBe('5.a');
    expect(nextLabel('5', ['5.a', '5.b'])).toBe('5.c');
    expect(nextLabel('5.a', ['5.b'])).toBe('5.c');
    expect(nextLabel('10.9', [])).toBe('10.10');
    const p = demoProject();
    const three = p.shots.find((s) => s.label === '3')!;
    const s = insertShotAfter(p, three.id);
    expect(p.shots[p.shots.indexOf(three) + 1]).toBe(s);
    expect(s.label).toBe('3.a');
    expect(s.sceneId).toBe(three.sceneId);
  });
});

describe('timestamp devices', () => {
  it('count files on the card from the files already there', () => {
    const p = demoProject();
    const zoom = makeDevice('Zoom', { naming: 'timestamp', start: 13, prefix: 'Z', ext: '.WAV' });
    p.devices.push(zoom);
    p.settings.rolling[zoom.id] = true;
    const t = launchTake(p, [p.shots[0].id])!;
    let N = computeNumbering(p);
    expect(N.files[t.id][zoom.id].num).toBe(13);
    expect(N.next[zoom.id].num).toBe(14);
    const chk = addDeviceEvent(p, 'check', zoom.id, 13);
    N = computeNumbering(p);
    expect(N.checks[chk.id].ok).toBe(true);
    addDeviceEvent(p, 'format', zoom.id);
    expect(computeNumbering(p).next[zoom.id].num).toBe(1);
  });
});
