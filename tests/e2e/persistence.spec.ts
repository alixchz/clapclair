import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { goTo, openDemo } from './helpers';

test('data survives a reload, and a backup restores on a fresh browser', async ({ page, browser }, info) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  await page.waitForTimeout(500); // debounced save
  await page.reload();
  await expect(page.getByLabel('Prochain fichier Cam A')).toContainText('C0002.MP4');

  await page.getByRole('button', { name: 'Fichier' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Sauvegarder le tournage/ }).click();
  mkdirSync(info.outputDir, { recursive: true });
  const backup = join(info.outputDir, 'backup.json');
  writeFileSync(backup, readFileSync(await (await dl).path()));

  const other = await browser.newContext();
  const p2 = await other.newPage();
  await p2.goto('/');
  await expect(p2.getByText('Aucun tournage pour l’instant')).toBeVisible();
  await p2.getByLabel('Fichier de sauvegarde').setInputFiles(backup);
  await goTo(p2, 'Tournage');
  await expect(p2.getByLabel('Prochain fichier Cam A')).toContainText('C0002.MP4');
  await p2.getByRole('link', { name: 'Tous les tournages' }).click();
  await expect(p2.locator('.proj')).toHaveCount(1);
  await other.close();
});

test('exports the annotated workbook', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('button', { name: 'Fichier' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter le classeur/ }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toMatch(/\.xlsx$/);
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await d.path());
  expect(wb.worksheets.map((w) => w.name)).toEqual(['Découpage', 'Planning', 'Accessoires', 'Journal']);
  expect(wb.getWorksheet('Planning')!.rowCount).toBe(7);
});
