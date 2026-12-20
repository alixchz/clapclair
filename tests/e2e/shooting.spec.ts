import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { goTo, openDemo } from './helpers';

test('follows the day plan, numbers files and fixes a gap', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  const list = page.getByRole('region', { name: 'Plans à tourner' });
  await expect(list.getByLabel('Journée suivie')).toHaveValue(/.+/);
  await expect(list.locator('.srow .pl-n')).toHaveText(['1', '5', '2']);
  await expect(list.locator('.srow.cur .pl-n')).toHaveText('1');

  const cam = page.getByLabel('Prochain fichier Cam A');
  await expect(cam).toContainText('C0001.MP4');
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  await expect(page.getByRole('status')).toContainText('Prise 1 : C0001.MP4, ZOOM0001.WAV');
  await page.keyboard.press('n');
  await expect(cam).toContainText('C0003.MP4');
  await page.keyboard.press('3');
  const current = page.locator('.take.cur');
  await expect(current.getByRole('button', { name: 'TB' })).toHaveAttribute('aria-pressed', 'true');
  await current.getByRole('button', { name: 'doublée' }).click();

  // The camera shows one more file than expected: a false start.
  await page.getByTestId('device-Cam A').getByRole('button', { name: 'Recalage' }).click();
  await page.getByLabel('Numéro affiché').fill('3');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(page.getByRole('dialog', { name: 'Écart sur Cam A' })).toBeVisible();
  await page.getByRole('button', { name: /Ajouter 1 prise vide/ }).click();
  await expect(page.getByTestId('device-Cam A')).toContainText('Vérifié');
  await expect(cam).toContainText('C0004.MP4');

  // In the can, next planned shot.
  await page.getByRole('button', { name: /Dans la boîte, plan suivant/ }).click();
  await expect(list.locator('.srow.cur .pl-n')).toHaveText('5');
  await expect(list.locator('.srow').first()).toContainText('Dans la boîte');

  // Insert a forgotten take before the first one: following files shift.
  const journal = page.getByRole('region', { name: 'Journal des prises' });
  await journal.getByRole('button', { name: 'Corriger' }).last().click();
  await page.getByRole('button', { name: /Prise oubliée/ }).click();
  await page.getByRole('dialog', { name: 'Prise' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(cam).toContainText('C0005.MP4');
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(cam).toContainText('C0004.MP4');

  // Resolve export.
  await page.getByRole('button', { name: 'Fichier' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter pour DaVinci Resolve/ }).click();
  const csvFile = await dl;
  expect(csvFile.suggestedFilename()).toMatch(/^Exemple_Les_cles_resolve_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.csv$/);
  const csv = readFileSync(await csvFile.path(), 'utf8');
  expect(csv.split('\r\n')[0]).toBe('File Name,Camera #,Scene,Shot,Take,Good Take,Keywords,Comments,Description');
  expect(csv).toContain('C0002.MP4,Cam A,1,P1,2,1,P1,TB ; doublée');
  expect(csv).toContain('C0003.MP4,Cam A,,,,,prise vide');
});

test('format resets numbering per device setting', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  await page.getByTestId('device-Son').getByRole('button', { name: 'Réglages Son' }).click();
  await page.getByRole('button', { name: /Formater la carte/ }).click();
  await page.getByRole('button', { name: 'Formater quand même' }).click();
  await expect(page.getByTestId('device-Son')).toContainText('carte 2');
  await expect(page.getByLabel('Prochain fichier Son')).toContainText('ZOOM0001.WAV');
  await expect(page.getByLabel('Prochain fichier Cam A')).toContainText('C0002.MP4');
});

test('the shot list can hide what is already shot or dropped', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  const list = page.getByRole('region', { name: 'Plans à tourner' });
  const rows = list.locator('.srow .pl-n');
  await expect(rows).toHaveText(['1', '5', '2']);

  await list.getByRole('checkbox', { name: /Masquer ce qui est dans la boîte/ }).check();
  await expect(rows).toHaveText(['1', '5', '2']);
  // In the can: shot 1 stays listed while it is the current one, then disappears.
  await page.getByRole('button', { name: /Dans la boîte, plan suivant/ }).click();
  await expect(rows).toHaveText(['5', '2']);
  await expect(list).toContainText('(1)');

  // The choice is kept, and unticking shows everything again.
  await page.waitForTimeout(500); // debounced save
  await page.reload();
  await expect(rows).toHaveText(['5', '2']);
  await list.getByRole('checkbox', { name: /Masquer ce qui est dans la boîte/ }).uncheck();
  await expect(rows).toHaveText(['1', '5', '2']);
});
