import { expect, test } from '@playwright/test';
import { goTo, openDemo } from './helpers';

test('timeline shows the film to scale and tracks what is shot', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Frise');
  const shots = page.getByRole('list', { name: 'Plans du film' }).getByRole('listitem');
  await expect(shots).toHaveCount(6);
  await expect(page.getByText('Durée estimée 0:28')).toBeVisible();
  await expect(page.locator('.tl-scene')).toHaveText(['Sc. 1 Le retour', 'Sc. 2 L’apéritif', 'Sc. 3 Les clés']);
  await expect(page.getByRole('listitem', { name: /Plan 4\.b, 0:05, À tourner, Flash-back/ })).toBeVisible();

  // Widths follow durations: shot 3 (8 s) is four times shot 5 (2 s).
  const w3 = (await page.getByRole('listitem', { name: /^Plan 3,/ }).boundingBox())!.width;
  const w5 = (await page.getByRole('listitem', { name: /^Plan 5,/ }).boundingBox())!.width;
  expect(Math.round(w3 / w5)).toBe(4);

  // Mark shot 1 in the can from the timeline.
  await page.getByRole('listitem', { name: /^Plan 1,/ }).click();
  const detail = page.getByRole('region', { name: 'Plan 1 sur la frise' });
  await detail.getByRole('checkbox', { name: 'Dans la boîte' }).check();
  await expect(page.getByTestId('tl-done')).toContainText('Dans la boîte 0:06 (21 %)');
  await expect(page.getByRole('listitem', { name: /^Plan 1,/ })).toHaveClass(/st-done/);

  // Change a duration; clear another one (counted as unknown, hatched).
  await detail.getByRole('button', { name: 'Plan suivant' }).click();
  const d2 = page.getByRole('region', { name: 'Plan 2 sur la frise' }).getByLabel('Durée du plan sélectionné');
  await d2.fill('1:00');
  await d2.press('Enter');
  await expect(page.getByText('Durée estimée 1:25')).toBeVisible();
  await goTo(page, 'Découpage');
  await expect(page.getByLabel('Durée du plan 2')).toHaveValue('1:00');
  await page.getByLabel('Durée du plan 3').fill('');
  await page.getByLabel('Durée du plan 3').press('Enter');
  await goTo(page, 'Frise');
  await expect(page.getByText('1 plan sans durée')).toBeVisible();
  await expect(page.getByRole('listitem', { name: /^Plan 3,/ })).toHaveClass(/est/);

  // Colour by scene, highlight a character.
  await page.getByRole('button', { name: 'Scène', exact: true }).click();
  await expect(page.locator('.tl-legend')).toContainText('Sc. 1 Le retour');
  await page.getByLabel('Mettre en évidence un personnage').selectOption({ label: 'Tom (Hugo B.)' });
  await expect(page.locator('.tl-shot.dim')).toHaveCount(3);
});

test('screen duration can be edited from the shooting view', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  const dur = page.getByLabel('Durée à l’écran du plan 1');
  await expect(dur).toHaveValue('6');
  await dur.fill('12');
  // Typing digits in the field must not trigger the rating shortcuts.
  await dur.press('Enter');
  await expect(page.locator('.journal > li')).toHaveCount(0);
  // Next shot: the field shows that shot's duration, not the previous one.
  await page.getByRole('button', { name: 'Plan suivant', exact: true }).click();
  await expect(page.getByLabel('Durée à l’écran du plan 5')).toHaveValue('2');
  await goTo(page, 'Frise');
  await expect(page.getByText('Durée estimée 0:34')).toBeVisible();
  await goTo(page, 'Découpage');
  await expect(page.getByLabel('Durée du plan 1')).toHaveValue('12');
});
