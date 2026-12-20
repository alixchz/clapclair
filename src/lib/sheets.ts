import Papa from 'papaparse';
import type { Cell, SheetData } from '../model/importer';
import type { SheetOut } from '../model/exports';

// exceljs is large: load it only when a spreadsheet is read or written.
async function excel() {
  const mod = await import('exceljs');
  return (mod as unknown as { default?: typeof mod }).default ?? mod;
}

type ExcelCellValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | Date
  | { richText?: { text: string }[]; formula?: string; sharedFormula?: string; result?: unknown; text?: string; error?: string };

function normalize(v: ExcelCellValue): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v instanceof Date) return v;
  if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
  if ('result' in v) return normalize(v.result as ExcelCellValue);
  if (v.formula || v.sharedFormula) return null;
  if (typeof v.text === 'string') return v.text;
  return null;
}

export async function readSpreadsheet(file: File): Promise<SheetData[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.tsv') || file.type === 'text/csv') {
    const text = await file.text();
    const res = Papa.parse<string[]>(text, { skipEmptyLines: false });
    return [{ name: file.name.replace(/\.[^.]+$/, ''), rows: res.data.map((r) => r.map((c) => (c === '' ? null : c))) }];
  }
  if (!name.endsWith('.xlsx') && !name.endsWith('.xlsm'))
    throw new Error('Format non pris en charge : enregistre la feuille en .xlsx ou .csv (Google Sheets : Fichier, Télécharger, .xlsx).');
  const ExcelJS = await excel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out: SheetData[] = [];
  wb.eachSheet((ws) => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const r: Cell[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        r[col - 1] = normalize(cell.value as ExcelCellValue);
      });
      rows[n - 1] = Array.from(r, (c) => c ?? null);
    });
    out.push({ name: ws.name, rows: Array.from(rows, (r) => r ?? []) });
  });
  return out;
}

export async function writeWorkbook(sheets: SheetOut[]): Promise<Blob> {
  const ExcelJS = await excel();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ClapClair';
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRows(s.rows);
    s.widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    ws.getRow(1).font = { bold: true };
    ws.eachRow((row) => row.eachCell((c) => (c.alignment = { wrapText: true, vertical: 'top' })));
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function downloadBlob(name: string, data: Blob | string, mime = 'application/octet-stream') {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}

export const fileSlug = (s: string) =>
  (s || 'tournage')
    .replace(/œ/g, 'oe')
    .replace(/Œ/g, 'OE')
    .replace(/æ/g, 'ae')
    .replace(/Æ/g, 'AE')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'tournage';

/**
 * Name of an exported file, stamped with the local date and time so that
 * successive versions sort and can be told apart:
 * Mon_tournage_resolve_2026-12-20_19-24-05.csv
 */
export function exportName(project: string, kind: string, ext: string, at: Date = new Date()): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())}_${p2(at.getHours())}-${p2(at.getMinutes())}-${p2(at.getSeconds())}`;
  return `${fileSlug(project)}_${kind}_${stamp}.${ext}`;
}

/** Backup file content: the project plus the time it was saved. */
export function backupJson(project: unknown, at: Date): string {
  return JSON.stringify({ app: 'clapclair', savedAt: at.getTime(), project });
}
