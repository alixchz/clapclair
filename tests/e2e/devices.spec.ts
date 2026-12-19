import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { goTo, openDemo } from './helpers';

test('a device can name its files from the start time of each take', async ({ page }) => {
  // Fixed wall clock (Europe/Paris, see playwright.config.ts); timers keep running.
  await page.clock.setFixedTime(new Date('2026-12-19T10:30:00+01:00'));
  await openDemo(page);
  await goTo(page, 'Tournage');

  await page.getByRole('button', { name: 'Actions Son' }).click();
  await page.getByRole('button', { name: /Modifier l’appareil/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Modifier Son' });
  await dlg.getByLabel('Nom des fichiers').selectOption('timestamp');
  await dlg.getByLabel('Préfixe du fichier').fill('ZOOM_');
  await dlg.getByLabel('Format de la date').fill('JJMMAA_HHMM');
  await expect(dlg.getByText('sans les secondes')).toBeVisible();
  await dlg.getByLabel('Format de la date').fill('JJMMAA_HHMMSS');
  await expect(dlg.getByText('sans les secondes')).toHaveCount(0);
  await expect(dlg.getByTestId('device-preview')).toHaveText('ZOOM_191226_103000.WAV');
  await dlg.getByRole('button', { name: 'Enregistrer' }).click();

  const card = page.getByTestId('device-Son');
  await expect(card).toContainText('ZOOM_191226_103000.WAV');
  await expect(card).toContainText('Horodaté, horloge à l’heure');

  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  await expect(page.getByRole('status')).toContainText('Prise 1 : C0001.MP4, ZOOM_191226_103000.WAV');
  const journal = page.getByRole('region', { name: 'Journal des prises' });
  await expect(journal).toContainText('ZOOM_191226_103000.WAV');

  // The recorder shows 10:30:05: it runs 5 s fast, past names follow.
  await card.getByRole('button', { name: 'Régler l’horloge' }).click();
  await page.getByLabel('Heure de l’appareil').fill('10:30:05');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(card).toContainText('horloge en avance de 5 s');
  await expect(journal).toContainText('ZOOM_191226_103005.WAV');
  // The counter camera is untouched.
  await expect(page.getByLabel('Prochain fichier Cam A')).toContainText('C0002.MP4');

  await page.getByRole('button', { name: 'Fichier' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter pour DaVinci Resolve/ }).click();
  const csv = readFileSync(await (await dl).path(), 'utf8');
  expect(csv).toContain('ZOOM_191226_103005.WAV,Son,1,P1,1,');
});
