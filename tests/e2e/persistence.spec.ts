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
  const saved = await dl;
  expect(saved.suggestedFilename()).toMatch(/^Exemple_Les_cles_sauvegarde_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json$/);
  mkdirSync(info.outputDir, { recursive: true });
  const backup = join(info.outputDir, 'backup.json');
  writeFileSync(backup, readFileSync(await saved.path()));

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

test('exports the annotated workbook, named with the time of export', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-20T19:24:05+01:00'));
  await openDemo(page);
  await page.getByRole('button', { name: 'Fichier' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter le classeur/ }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('Exemple_Les_cles_classeur_2026-12-20_19-24-05.xlsx');
  // An xlsx is a zip archive; its content is checked in tests/unit/workbook.test.ts.
  const bytes = readFileSync(await d.path());
  expect(bytes.subarray(0, 2).toString()).toBe('PK');
  expect(bytes.length).toBeGreaterThan(4000);
});
