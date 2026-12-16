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
