import { expect, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { SAMPLE_HEADER, SAMPLE_ROWS } from '../../src/lib/demo-data';

/** Write the made-up sample shot list as a real .xlsx file. */
export async function sampleXlsx(dir: string): Promise<string> {
  mkdirSync(dir, { recursive: true });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Découpage');
  ws.addRow(SAMPLE_HEADER);
  for (const r of SAMPLE_ROWS) ws.addRow(r);
  const file = join(dir, 'shotlist.xlsx');
  await wb.xlsx.writeFile(file);
  return file;
}

export async function createProject(page: Page, name = 'Test') {
  await page.goto('/');
  await page.getByLabel('Nom du tournage').fill(name);
  await page.getByRole('button', { name: 'Créer le tournage' }).click();
  await expect(page.getByRole('link', { name: 'Découpage', exact: true })).toHaveAttribute('aria-current', 'page');
}

export async function importSample(page: Page, dir: string) {
  const file = await sampleXlsx(dir);
  await page.getByRole('button', { name: 'Importer une shotlist' }).first().click();
  await page.getByLabel('Fichier de shotlist').setInputFiles(file);
  await expect(page.getByRole('table', { name: 'Correspondance des colonnes' })).toBeVisible();
  await page.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('6 plans importés');
}

export const goTo = (page: Page, view: string) => page.getByRole('link', { name: view, exact: true }).click();

export async function openDemo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Essayer avec un exemple' }).click();
  await expect(page.getByRole('link', { name: 'Planning', exact: true })).toHaveAttribute('aria-current', 'page');
}
