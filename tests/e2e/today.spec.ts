import { expect, test, type Page } from '@playwright/test';
import { goTo, openDemo } from './helpers';

/** The demo's first day is a week after the demo is created. */
async function onTheDay(page: Page, hour: string) {
  await page.clock.setFixedTime(new Date('2026-12-12T09:00:00+01:00'));
  await openDemo(page);
  await page.clock.setFixedTime(new Date(`2026-12-19T${hour}:00+01:00`));
  await goTo(page, 'Découpage');
  await goTo(page, 'Planning');
}

test('a line marks the current time, and « On en est là » shifts what follows', async ({ page }) => {
  await onTheDay(page, '09:45');
  const day = page.getByRole('article', { name: /Cuisine/ });
  await expect(day.getByRole('note')).toHaveAccessibleName('Maintenant 09:45, 25 min de retard, fin vers 10:30');
  // Other days show no line.
  await expect(page.getByRole('note')).toHaveCount(1);
  await day.getByText('Les clés glissent').hover();
  await day.getByRole('button', { name: 'On en est là : plan 5' }).click();
  await expect(page.getByRole('status')).toContainText('La suite est retardée de 25 min');
  await expect(day.locator('.when')).toHaveText(['09:00', '09:45', '09:50', '10:00']);
  await expect(day).toContainText('Horaires recalés : +25 min');

  // The shooting view follows, and can do the same.
  await goTo(page, 'Tournage');
  await expect(page.getByRole('note')).toHaveCount(1);
  await page.getByRole('button', { name: /Plan 2,/ }).click();
  await page.getByRole('button', { name: /On en est là/ }).click();
  await expect(page.getByRole('status')).toContainText('avancée de 5 min');

  await goTo(page, 'Planning');
  await day.getByRole('button', { name: 'Revenir au plan' }).click();
  await expect(day.locator('.when')).toHaveText(['09:00', '09:20', '09:25', '09:35']);
});

test('the call sheet is copied as a picture and downloaded as JPG', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await onTheDay(page, '08:00');
  const day = page.getByRole('article', { name: /Cuisine/ });
  await day.getByRole('button', { name: 'Feuille de service' }).click();
  await page.getByLabel('Infos pratiques').fill('Rendez-vous 8 h 30 devant le portail');
  await page.getByLabel('Contacts des comédiens').check();
  await expect(page.getByRole('img', { name: 'Feuille de service, Cuisine' })).toBeVisible();
  await page.getByRole('button', { name: 'Copier l’image' }).click();
  await expect(page.getByRole('status')).toContainText('Image copiée');
  const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((i) => [...i.types]));
  expect(types).toContain('image/png');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le JPG' }).click();
  expect((await dl).suggestedFilename()).toBe('Exemple_Les_cles_feuille_de_service_2026-12-19_08-00-00.jpg');
});

test('each person gets their own call sheet from Personnages', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await onTheDay(page, '08:00');
  await goTo(page, 'Personnages');
  await page.getByRole('button', { name: 'Feuille de service de Camille R.' }).click();
  const dialog = page.getByRole('dialog', { name: 'Feuille de service' });
  await expect(dialog.getByRole('img', { name: 'Feuille de service, Camille R.' })).toBeVisible();
  if (process.env.SHOT) {
    await page.screenshot({ path: process.env.SHOT });
    const d = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Télécharger le JPG' }).click();
    await (await d).saveAs(process.env.SHOT + '.jpg');
  }
  // Straight to the next person, without closing.
  await dialog.getByLabel('Personne').selectOption({ label: 'Hugo B. (Tom)' });
  await expect(dialog.getByRole('img', { name: 'Feuille de service, Hugo B.' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Copier l’image' }).click();
  await expect(dialog.getByRole('button', { name: 'Copiée ✓' })).toBeVisible();
  const dl = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Télécharger le JPG' }).click();
  expect((await dl).suggestedFilename()).toBe('Exemple_Les_cles_feuille_de_service_Hugo_B_2026-12-19_08-00-00.jpg');
});
