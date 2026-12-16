import { expect, test } from '@playwright/test';
import { createProject, goTo, importSample, sampleXlsx, shotRows } from './helpers';

test('groups shots into scenes, with flash-backs and editable durations', async ({ page }, info) => {
  await createProject(page, 'Scènes');
  await importSample(page, info.outputDir);
  await expect(page.getByRole('status')).toContainText('3 scènes');
  const heads = page.locator('tr.scene-head');
  await expect(heads).toHaveCount(3);
  await expect(heads.first()).toContainText('Scène 1');
  await expect(heads.first()).toContainText('2 plans, 0:09');

  // Describe scene 2.
  await page.getByRole('button', { name: 'Modifier la scène 2' }).click();
  const row = page.getByRole('row', { name: 'Scène 2' });
  await row.getByLabel('Titre de la scène').fill('L’apéritif');
  await row.getByLabel('Intérieur ou extérieur').selectOption('INT');
  await row.getByLabel('Lieu de la scène').fill('Salon');
  await row.getByLabel('Lieu de la scène').press('Enter');
  await page.getByRole('dialog', { name: 'Scènes' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(heads.nth(1)).toContainText('Scène 2 : L’apéritif (INT · Salon)');

  // Split shots 4.a and 4.b into a new scene, mark 4.b as a flash-back.
  await page.getByRole('checkbox', { name: 'Sélectionner le plan 4.a' }).click();
  await page.getByRole('checkbox', { name: 'Sélectionner le plan 4.b' }).click();
  await page.getByLabel('Scène de la sélection').selectOption({ label: 'Nouvelle scène avec la sélection' });
  await expect(page.getByRole('status')).toContainText('Scène 4 créée');
  await page.getByRole('dialog', { name: 'Scènes' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(heads).toHaveCount(4);
  await expect(heads.nth(2)).toContainText('Scène 4');
  await page.getByRole('button', { name: 'Désélectionner' }).click();
  await page.getByRole('checkbox', { name: 'Sélectionner le plan 4.b' }).click();
  await page.getByLabel('Temporalité de la sélection').selectOption('flashback');
  await expect(shotRows(page).nth(4).locator('.shift')).toHaveText('FB');

  // Durations accept seconds or mm:ss and update the scene totals.
  const dur = page.getByLabel('Durée du plan 2');
  await dur.fill('1:15');
  await dur.press('Enter');
  await expect(dur).toHaveValue('1:15');
  await expect(heads.first()).toContainText('2 plans, 1:21');

  // A flat list shows the scene as a column.
  await page.getByRole('checkbox', { name: 'Par scène' }).uncheck();
  await expect(heads).toHaveCount(0);
  await expect(page.locator('table.grid').getByRole('columnheader', { name: 'Scène' })).toBeVisible();

  // Planning can group the shots to place by scene.
  await goTo(page, 'Planning');
  const pool = page.getByRole('region', { name: 'Plans à placer' });
  await pool.getByLabel('Regrouper par').selectOption({ label: 'scène' });
  await expect(pool.locator('.group-head')).toHaveCount(4);
  await pool.getByRole('checkbox', { name: /Sélectionner le groupe Scène 4/ }).check();
  await expect(pool).toContainText('2 sélectionnés');
});

test('creates scenes from shot numbers', async ({ page }, info) => {
  await createProject(page, 'Numéros');
  const file = await sampleXlsx(info.outputDir);
  await page.getByRole('button', { name: 'Importer une shotlist' }).first().click();
  await page.getByLabel('Fichier de shotlist').setInputFiles(file);
  await page.getByLabel('Destination de la colonne Séquence').selectOption('ignore');
  await page.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(page.locator('tr.scene-head')).toHaveCount(0);

  await page.getByRole('button', { name: 'Scènes', exact: true }).click();
  await page.getByRole('button', { name: /Ranger d’après les numéros de plan/ }).click();
  await expect(page.getByRole('status')).toContainText('6 plans rangés, 5 scènes créées');
  await page.getByRole('dialog', { name: 'Scènes' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(page.locator('tr.scene-head').nth(3)).toContainText('Scène 4');
  await expect(page.locator('tr.scene-head').nth(3)).toContainText('2 plans');
});
