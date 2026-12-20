import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { demoProject } from '../../src/lib/demo';
import { workbookSheets } from '../../src/model/exports';
import { writeWorkbook } from '../../src/lib/sheets';

describe('annotated workbook', () => {
  it('writes every sheet and reads back', async () => {
    const p = demoProject();
    const blob = await writeWorkbook(workbookSheets(p));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Découpage', 'Planning', 'Comédiens', 'Accessoires', 'Journal']);
    expect(wb.getWorksheet('Planning')!.rowCount).toBe(7);
    const head = (wb.getWorksheet('Découpage')!.getRow(1).values as unknown[]).slice(1, 5);
    expect(head).toEqual(['Scène', 'Plan', 'Statut', 'Durée (s)']);
    const cast = wb.getWorksheet('Comédiens')!;
    expect(cast.getRow(2).getCell(1).value).toBe('Léa');
    expect(cast.getRow(2).getCell(2).value).toBe('Camille R.');
  });
});

describe('export file names', () => {
  it('carry the project name, the kind and a sortable local timestamp', async () => {
    const { exportName } = await import('../../src/lib/sheets');
    expect(exportName('Nikon 2027 : l’œil', 'resolve', 'csv', new Date(2026, 11, 20, 9, 4, 5))).toBe('Nikon_2027_l_oeil_resolve_2026-12-20_09-04-05.csv');
    expect(exportName('', 'sauvegarde', 'json', new Date(2026, 0, 2, 23, 59, 0))).toBe('tournage_sauvegarde_2026-01-02_23-59-00.json');
  });
});
