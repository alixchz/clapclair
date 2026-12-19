import { expect, test } from '@playwright/test';
import { createProject, goTo, importSample } from './helpers';

test('groups by location, multi-selects and schedules with times', async ({ page }, info) => {
  await createProject(page, 'Planning');
  await importSample(page, info.outputDir);
  await goTo(page, 'Planning');
  const pool = page.getByRole('region', { name: 'Plans à placer' });
  await expect(pool.getByLabel('Regrouper par')).toHaveValue(/.+/);
  await pool.getByRole('checkbox', { name: 'Sélectionner le groupe Cuisine' }).check();
  await expect(pool).toContainText('3 sélectionnés, 35 min');
  await page.getByRole('button', { name: 'Placer', exact: true }).click();

  const day = page.getByRole('article', { name: 'Jour 1' });
  await day.getByLabel('Début de journée').fill('08:00');
  await expect(day.locator('.day-item .when')).toHaveText(['08:00', '08:20', '08:30']);
  await expect(day).toContainText('3 plans, 35 min, fin vers 08:35');

  // Reorder, add a break, change a duration.
  await day.locator('.day-item').first().getByRole('button', { name: 'Descendre' }).click();
  await expect(day.locator('.day-item .pl-n')).toHaveText(['2', '1', '5']);
  await day.getByLabel('Ajouter un bloc').selectOption('Repas|60');
  await expect(day).toContainText('1 h35');
  await day.getByLabel('Temps de tournage du plan 5').fill('25');
  await day.getByLabel('Temps de tournage du plan 5').press('Enter');
  await expect(day).toContainText('fin vers 09:55');

  // Simple order mode hides times.
  await page.getByRole('button', { name: 'Ordre simple' }).click();
  await expect(day.locator('.day-item .when').first()).toHaveText('1.');
});

test('shift-click selects a range and drag & drop places shots', async ({ page }, info) => {
  await createProject(page, 'DnD');
  await importSample(page, info.outputDir);
  await goTo(page, 'Planning');
  const pool = page.getByRole('region', { name: 'Plans à placer' });
  await pool.getByLabel('Regrouper par').selectOption('');
  const rows = pool.locator('.pool-row');
  await rows.nth(0).click();
  await rows.nth(3).click({ modifiers: ['Shift'] });
  await expect(pool).toContainText('4 sélectionnés');
  await page.getByRole('button', { name: 'Ajouter un jour' }).click();
  const day2 = page.getByRole('article', { name: 'Jour 2' });
  await rows.nth(0).dragTo(day2.locator('.day-items'));
  await expect(day2.locator('.day-item')).toHaveCount(4);
  await expect(rows).toHaveCount(2);
  // Dragging an item back to the pool unschedules it.
  await day2.locator('.day-item').first().dragTo(pool);
  await expect(rows).toHaveCount(3);
});

test('any property can group the shots to place, long text included', async ({ page }, info) => {
  await createProject(page, 'Regrouper');
  await importSample(page, info.outputDir);
  await goTo(page, 'Réglages');
  await page.getByLabel('Type de Valeur').selectOption('longtext');
  await goTo(page, 'Planning');
  const group = page.getByRole('region', { name: 'Plans à placer' }).getByLabel('Regrouper par');
  await expect(group.locator('option', { hasText: 'Action' })).toHaveCount(0);
  await group.selectOption({ label: 'Valeur' });
  await expect(page.locator('.group-head b')).toHaveText(['Insert', 'Large', 'Moyen', 'Serré']);
});
