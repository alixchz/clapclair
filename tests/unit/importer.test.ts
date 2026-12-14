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
    expect(by('Durée à l’écran (s)')).toMatchObject({ kind: 'new', type: 'number', role: 'screenSeconds' });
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
    expect(lieu.options).toEqual(['Cuisine', 'Salon']);
    expect(project.shots[0].shootMin).toBe(20);
    expect(project.fields.some((f) => f.name === 'Sur qui')).toBe(false);
  });

  it('keeps takes when re-importing an edited sheet', () => {
    const p0 = makeProject();
    const { project: p } = applyImport(p0, sheet, 0, guessMapping(sheet, 0, []));
    const shot3 = p.shots[2];
    launchTake(p, [shot3.id]);
    const edited: SheetData = { name: 'x', rows: sheet.rows.filter((r, i) => i === 0 || r[0] !== 3) };
    const { project: q, stats } = applyImport(p, edited, 0, guessMapping(edited, 0, p.fields));
    expect(stats.updated).toBe(5);
    expect(stats.kept).toBe(1);
    expect(q.shots.find((s) => s.id === shot3.id)).toBeTruthy();
    expect(q.fields.length).toBe(p.fields.length);
  });
});
