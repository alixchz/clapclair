import { describe, expect, it } from 'vitest';
import { makeProject } from '../../src/model/factory';
import { applyImport, detectHeaderRow, guessMapping, importBaseFields, type SheetData } from '../../src/model/importer';
import { launchTake } from '../../src/model/ops';
import { shotListSheet } from '../../src/lib/demo-data';

describe('shot-list import', () => {
  const sheet = shotListSheet();

  it('finds the header row and guesses targets', () => {
    expect(detectHeaderRow(sheet.rows)).toBe(0);
    const m = guessMapping(sheet, 0, []);
    const by = (h: string) => m.find((x) => x.header === h)!.target;
    expect(by('Numéro du plan')).toEqual({ kind: 'label' });
    expect(by('Durée de tournage (min)')).toEqual({ kind: 'shootMin' });
    expect(by('Accessoires')).toMatchObject({ kind: 'new', type: 'list', role: 'props' });
    expect(by('Personnages')).toMatchObject({ kind: 'new', type: 'list', role: 'characters' });
    expect(by('Action')).toMatchObject({ kind: 'new', type: 'longtext', role: 'description' });
    expect(by('Lieu')).toMatchObject({ kind: 'new', role: 'location' });
    expect(by('Durée à l’écran (s)')).toEqual({ kind: 'screenSec' });
    expect(by('Séquence')).toEqual({ kind: 'scene' });
    expect(by('Prise 1')).toEqual({ kind: 'ignore' });
  });

  it('detects an unnamed checkbox column as "done"', () => {
    const s: SheetData = {
      name: 'x',
      rows: [
        [null, 'plan', 'action'],
        [true, 1, 'a'],
        [false, 2, 'b'],
        [true, 3, 'c'],
      ],
    };
    const m = guessMapping(s, 0, []);
    expect(m[0].target).toEqual({ kind: 'done' });
    const { project } = applyImport(makeProject(), s, 0, m);
    expect(project.shots.map((x) => x.done)).toEqual([true, false, true]);
  });

  it('builds shots and typed fields, replacing placeholder fields of an empty project', () => {
    const p = makeProject();
    const m = guessMapping(sheet, 0, importBaseFields(p));
    const { project, stats } = applyImport(p, sheet, 0, m);
    expect(stats.added).toBe(6);
    expect(project.shots.map((s) => s.label)).toEqual(['1', '2', '3', '4.a', '4.b', '5']);
    const props = project.fields.find((f) => f.role === 'props')!;
    expect(project.shots[2].values[props.id]).toEqual(['Gants blancs', 'Verre de champagne']);
    const lieu = project.fields.find((f) => f.role === 'location')!;
    expect(lieu.type).toBe('select');
    expect(lieu.options).toEqual(['Cuisine', 'Salon', 'Rue']);
    expect(project.shots[0].shootMin).toBe(20);
    expect(project.shots.map((s) => s.screenSec)).toEqual([6, 3, 8, 4, 5, 2]);
    // Scenes: a blank cell continues the scene above.
    expect(project.scenes.map((s) => s.label)).toEqual(['1', '2', '3']);
    expect(project.shots.map((s) => project.scenes.find((x) => x.id === s.sceneId)?.label)).toEqual(['1', '1', '2', '2', '2', '3']);
    expect(project.fields.some((f) => f.name === 'Sur qui')).toBe(false);
  });

  it('keeps takes when re-importing an edited sheet', () => {
    const p0 = makeProject();
    const { project: p } = applyImport(p0, sheet, 0, guessMapping(sheet, 0, []));
    const shot3 = p.shots[2];
    launchTake(p, [shot3.id]);
    const edited: SheetData = { name: 'x', rows: sheet.rows.filter((r, i) => i === 0 || r[1] !== 3) };
    const { project: q, stats } = applyImport(p, edited, 0, guessMapping(edited, 0, p.fields));
    expect(stats.updated).toBe(5);
    expect(stats.kept).toBe(1);
    expect(q.shots.find((s) => s.id === shot3.id)).toBeTruthy();
    expect(q.fields.length).toBe(p.fields.length);
    expect(q.scenes.length).toBe(3);
  });
});

describe('migration', () => {
  it('turns the v1 screen-duration property into the core field', async () => {
    const { migrate, makeField, makeShot } = await import('../../src/model/factory');
    const p = makeProject() as unknown as Record<string, unknown> & { fields: unknown[]; shots: unknown[] };
    const f = makeField('Durée (s)', { type: 'number', role: 'screenSeconds' as never });
    p.fields.push(f);
    const legacy = { ...makeShot('1'), values: { [f.id]: 7 } } as Record<string, unknown>;
    delete legacy.screenSec;
    delete legacy.sceneId;
    p.shots = [legacy];
    delete p.scenes;
    delete p.characters;
    const m = migrate(p);
    expect(m.shots[0].screenSec).toBe(7);
    expect(m.shots[0].sceneId).toBeNull();
    expect(m.fields.some((x) => x.id === f.id)).toBe(false);
    expect(m.scenes).toEqual([]);
    expect(m.characters).toEqual([]);
  });
});

describe('type guessing', () => {
  it('treats often-repeated values as choices, even long ones', async () => {
    const { guessType } = await import('../../src/model/importer');
    const moves = ['Travelling arrière ou dézoome numérique', 'Fixe (ou sur shoulder)', 'Panoramique lent de gauche à droite'];
    const col = Array.from({ length: 30 }, (_, i) => moves[i % 3] + (i % 3 === 0 ? ' vers le visage de P1' : ''));
    expect(guessType(col)).toBe('select');
    // Unique long sentences stay long text.
    expect(guessType(col.map((t, i) => `${t} ${i}`))).toBe('longtext');
    expect(guessType(['a\nb', 'c', 'd'])).toBe('longtext');
  });
});
