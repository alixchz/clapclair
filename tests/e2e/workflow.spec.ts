import { expect, test, type Locator, type Page } from '@playwright/test';
import { goTo, openDemo } from './helpers';

/** Drag with real mouse events (HTML5 drag and drop), dropping on the upper part of `to`. */
async function dragTo(_page: Page, from: Locator, to: Locator) {
  await from.dragTo(to, { targetPosition: { x: 20, y: 4 } });
}

test('tabs are ordered for the shoot and the timeline has its name', async ({ page }) => {
  await openDemo(page);
  await expect(page.getByRole('navigation', { name: 'Vues' }).getByRole('link')).toHaveText([
    'Découpage',
    'Planning',
    'Tournage',
    'Timeline',
    'Personnages',
    'Accessoires',
    'Dérushage',
    'Réglages',
  ]);
  // Old address of the timeline still works.
  await page.goto(page.url().replace(/\/planning$/, '/frise'));
  await expect(page.getByRole('link', { name: 'Timeline', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('shooting view: drag to reorder, colours, status under the number, key properties', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  const list = page.getByRole('region', { name: 'Plans à tourner' });
  const rows = list.locator('.srow .pl-n');
  await expect(rows).toHaveText(['1', '5', '2']);
  await expect(page.getByRole('button', { name: 'Plan suivant', exact: true })).toHaveCount(0);

  // Focused shot: key properties on one line under the action.
  await expect(page.getByLabel('Propriétés du plan')).toHaveText('Valeur Large');

  // Drag shot 2 before shot 5: the day's shooting order changes everywhere.
  await dragTo(page, list.locator('li', { has: page.getByRole('button', { name: /^Plan 2,/ }) }), list.locator('li', { has: page.getByRole('button', { name: /^Plan 5,/ }) }));
  await expect(rows).toHaveText(['1', '2', '5']);
  await goTo(page, 'Planning');
  await expect(page.getByRole('article', { name: /^Cuisine/ }).locator('.day-item.shot .pl-n')).toHaveText(['1', '2', '5']);

  // Colours and status label under the number.
  await goTo(page, 'Tournage');
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  const one = list.getByRole('button', { name: /^Plan 1,/ });
  await expect(one).toHaveClass(/st-started/);
  await expect(one.locator('.srow-st').first()).toHaveText('Commencé');
  await page.getByRole('button', { name: /Dans la boîte, plan suivant/ }).click();
  await expect(one).toHaveClass(/st-done/);
  await expect(list.locator('.srow').nth(1)).toContainText('Serré');
});

test('planning: colours, no arrows, several items moved at once across days', async ({ page }) => {
  await openDemo(page);
  const d1 = page.getByRole('article', { name: /^Cuisine/ });
  const d2 = page.getByRole('article', { name: /^Salon/ });
  await expect(d1.getByRole('button', { name: 'Monter' })).toHaveCount(0);
  await expect(d1.locator('.day-item.shot').first()).toContainText('Large');

  // Shift-click selects 1 to 2 (1, 5, 2), then one drag moves the three to the top of day 2.
  await d1.getByRole('checkbox', { name: 'Sélectionner le plan 1 au planning' }).click();
  await d1.getByRole('checkbox', { name: 'Sélectionner le plan 2 au planning' }).click({ modifiers: ['Shift'] });
  await expect(page.getByLabel('Éléments sélectionnés')).toContainText('3 sélectionnés');
  await dragTo(page, d1.locator('.day-item.shot').nth(1), d2.locator('.day-item').first());
  await expect(d2.locator('.day-item.shot .pl-n')).toHaveText(['1', '5', '2', '3', '4.a']);
  await expect(d1.locator('.day-item.shot')).toHaveCount(0);

  // Status colours.
  await goTo(page, 'Découpage');
  await page.getByRole('button', { name: 'Ouvrir le plan 3' }).click();
  await page.getByRole('complementary', { name: 'Plan 3' }).getByRole('checkbox', { name: 'Dans la boîte' }).check();
  await goTo(page, 'Planning');
  await expect(d2.locator('.day-item.shot').nth(3)).toHaveClass(/st-done/);
});

test('breakdown: add a shot after the selected one, Roll button on each row opens it in the shooting view', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Découpage');
  await page.getByRole('button', { name: 'Ouvrir le plan 3' }).click();
  await page.getByRole('button', { name: 'Ajouter un plan après le 3' }).click();
  await expect(page.getByRole('complementary', { name: 'Plan 3.a' })).toBeVisible();
  const labels = page.locator('table.grid tbody tr:not(.scene-head) td.lbl button');
  await expect(labels).toHaveText(['1', '2', '3', '3.a', '4.a', '4.b', '5']);

  // Roll straight from the table row, without opening the shot.
  await page.getByRole('row', { name: /Ouvrir le plan 4\.a/ }).getByRole('button', { name: 'Roll, plan 4.a' }).click();
  await expect(page.getByRole('link', { name: 'Tournage', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.sh-n')).toHaveText('4.a');
  await expect(page.getByLabel('Journée suivie')).toHaveValue(/.+/);
  await expect(page.locator('.srow.cur .pl-n')).toHaveText('4.a');
});

test('timeline detail shows key properties and opens the shot in the shooting view', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Timeline');
  await page.getByRole('listitem', { name: /^Plan 5,/ }).click();
  const detail = page.getByRole('region', { name: 'Plan 5 sur la frise' });
  await expect(detail.getByLabel('Propriétés du plan')).toHaveText('Valeur Insert');
  await detail.getByRole('button', { name: 'Roll, plan 5' }).click();
  await expect(page.locator('.sh-n')).toHaveText('5');
});

test('the shot summary properties are chosen in the settings', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Réglages');
  await page.getByRole('checkbox', { name: 'Lieu dans le résumé du plan' }).check();
  await page.getByRole('checkbox', { name: 'Valeur dans le résumé du plan' }).uncheck();
  await goTo(page, 'Tournage');
  await expect(page.getByLabel('Propriétés du plan')).toHaveText('Lieu Cuisine');
});
