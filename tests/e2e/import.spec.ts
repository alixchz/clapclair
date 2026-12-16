import { expect, test } from '@playwright/test';
import { createProject, goTo, importSample, sampleXlsx, shotRows } from './helpers';

test('imports a shot list with a custom column mapping', async ({ page }, info) => {
  await createProject(page, 'Import');
  const file = await sampleXlsx(info.outputDir);
  await page.getByRole('button', { name: 'Importer une shotlist' }).first().click();
  await page.getByLabel('Fichier de shotlist').setInputFiles(file);

  const map = page.getByRole('table', { name: 'Correspondance des colonnes' });
  await expect(map.getByLabel('Destination de la colonne Numéro du plan')).toHaveValue('label');
  await expect(map.getByLabel('Destination de la colonne Durée de tournage (min)')).toHaveValue('shootMin');
  await expect(map.getByLabel('Destination de la colonne Durée à l’écran (s)')).toHaveValue('screenSec');
  await expect(map.getByLabel('Destination de la colonne Séquence')).toHaveValue('scene');
  // Empty take columns are hidden; ignore "Lieu" and rename "Valeur".
  await expect(map.getByText('Prise 1')).toHaveCount(0);
  await map.getByLabel('Destination de la colonne Lieu').selectOption('ignore');
  const valeur = map.getByRole('row').filter({ hasText: 'C : Valeur' });
  await valeur.getByLabel('Nom de la propriété').fill('Valeur de plan');
  await page.getByRole('button', { name: 'Importer', exact: true }).click();

  await expect(page.getByRole('status')).toContainText('6 plans importés, 4 accessoires détectés, 2 personnages, 3 scènes');
  const grid = page.locator('table.grid');
  await expect(shotRows(page)).toHaveCount(6);
  await expect(grid.getByRole('columnheader', { name: 'Valeur de plan' })).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: 'Lieu' })).toHaveCount(0);
  await expect(shotRows(page).first()).toContainText('Léa entre et pose les clés');
  await expect(page.getByLabel('Durée du plan 3')).toHaveValue('8');
});

test('re-importing keeps takes and done status', async ({ page }, info) => {
  await createProject(page, 'Réimport');
  await importSample(page, info.outputDir);
  await goTo(page, 'Tournage');
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
  await goTo(page, 'Découpage');
  await importSample(page, info.outputDir);
  await expect(page.getByRole('status')).toContainText('6 mis à jour');
  await expect(shotRows(page).first()).toContainText('Commencé');
});

test('shot panel edits a typed property and filters by status', async ({ page }, info) => {
  await createProject(page, 'Fiche');
  await importSample(page, info.outputDir);
  await page.getByRole('button', { name: 'Ouvrir le plan 3' }).click();
  const panel = page.getByRole('complementary', { name: 'Plan 3' });
  await panel.getByRole('checkbox', { name: 'Dans la boîte' }).check();
  await panel.getByLabel('Action').fill('Tom sert trois verres.');
  await panel.getByLabel('Action').blur();
  await expect(shotRows(page).nth(2)).toContainText('Tom sert trois verres.');
  await page.getByRole('button', { name: /^Dans la boîte/ }).click();
  await expect(shotRows(page)).toHaveCount(1);
});
