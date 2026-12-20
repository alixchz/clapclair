import { expect, test } from '@playwright/test';
import { goTo, openDemo } from './helpers';

test('shooting view works on a phone', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  await expect(page.getByRole('region', { name: 'Plan en cours' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Plans à tourner' })).toBeHidden();
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  await page.getByRole('tab', { name: 'Journal' }).click();
  await expect(page.getByRole('region', { name: 'Journal des prises' })).toContainText('C0001.MP4');
  await page.getByRole('tab', { name: 'Plans' }).click();
  await page.locator('.srow').nth(1).click();
  await expect(page.locator('.sh-n')).toHaveText('5');
});

test('planning switches panes on a phone', async ({ page }) => {
  await openDemo(page);
  await expect(page.getByRole('region', { name: 'Plans à placer' })).toBeVisible();
  await page.getByRole('tab', { name: 'Journées' }).click();
  await expect(page.getByRole('region', { name: 'Journées de tournage' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Plans à placer' })).toBeHidden();
});

test('timeline scrolls and selects on a phone', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Timeline');
  await page.getByRole('listitem', { name: /^Plan 4\.b,/ }).click();
  await expect(page.getByRole('region', { name: 'Plan 4.b sur la frise' })).toBeVisible();
});
