import ExcelJS from 'exceljs';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SAMPLE_HEADER, SAMPLE_ROWS } from '../../src/lib/demo-data';

const FILE = fileURLToPath(new URL('../fixtures/shotlist.xlsx', import.meta.url));

/** Run with UPDATE_FIXTURES=1 (npm run fixtures) after changing demo-data.ts. */
describe('e2e fixture', () => {
  it('shotlist.xlsx matches the sample data', async () => {
    if (process.env.UPDATE_FIXTURES || !existsSync(FILE)) {
      mkdirSync(dirname(FILE), { recursive: true });
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Découpage');
      ws.addRow(SAMPLE_HEADER);
      for (const r of SAMPLE_ROWS) ws.addRow(r);
      await wb.xlsx.writeFile(FILE);
    }
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(FILE);
    const rows: unknown[][] = [];
    wb.worksheets[0].eachRow({ includeEmpty: true }, (row) => {
      const vals = (row.values as unknown[]).slice(1);
      rows.push(Array.from({ length: SAMPLE_HEADER.length }, (_, i) => vals[i] ?? null));
    });
    expect(rows, 'tests/fixtures/shotlist.xlsx is out of date: run npm run fixtures').toEqual([SAMPLE_HEADER, ...SAMPLE_ROWS]);
  });
});
