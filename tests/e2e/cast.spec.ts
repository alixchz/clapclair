import { expect, test } from '@playwright/test';
import { createProject, goTo, importSample } from './helpers';

test('characters: actors, costumes, schedule and merge', async ({ page }, info) => {
  await createProject(page, 'Distribution');
  await importSample(page, info.outputDir);
  await goTo(page, 'Personnages');
  const lea = page.getByRole('article', { name: 'Personnage Léa' });
  await expect(page.getByRole('article', { name: /^Personnage/ })).toHaveCount(2);
  await expect(lea).toContainText('4 plans, 2 scènes, 0:18 à l’écran');

  await lea.getByLabel('Comédien de Léa').fill('Camille R.');
  await lea.getByLabel('Comédien de Léa').press('Enter');
  await lea.getByRole('button', { name: 'Ajouter un costume' }).click();
  const costume = lea.getByLabel('Nom du costume');
  await costume.fill('Manteau rouge');
  await costume.press('Enter');
  await lea.getByRole('button', { name: '1', exact: true }).click();
  await lea.getByLabel('Statut du costume Manteau rouge').selectOption('found');
  await expect(lea).toContainText('Pas encore planifiés : 1, 2, 4.a, 4.b');

  // Schedule the kitchen shots, then read Léa's call times.
  await goTo(page, 'Planning');
  await page.getByRole('checkbox', { name: 'Sélectionner le groupe Cuisine' }).check();
  await page.getByRole('button', { name: 'Placer', exact: true }).click();
  await goTo(page, 'Personnages');
  const matrix = page.getByRole('region', { name: 'Planning des comédiens' });
  await expect(matrix.getByRole('row', { name: /Léa/ })).toContainText('09:00–09:30');
  await expect(lea).toContainText('Jour 1 · 09:00–09:30 · plans 1, 2');
  await expect(matrix.getByRole('row', { name: /Tom/ })).toContainText('09:00–09:20');

  // The shooting view shows actor and costume for the scene.
  await goTo(page, 'Tournage');
  await expect(page.locator('.pchip.cast').first()).toContainText('Léa (Camille R.) · Manteau rouge');

  // A new spelling in the shot list, merged into Léa.
  await goTo(page, 'Découpage');
  await page.getByRole('button', { name: 'Ouvrir le plan 5' }).click();
  const who = page.getByRole('complementary', { name: 'Plan 5' }).getByLabel('Personnages');
  await who.fill('L.');
  await who.blur();
  await goTo(page, 'Personnages');
  await page.getByRole('button', { name: 'Extraire de la shotlist (1 nouveau)' }).click();
  await expect(page.getByRole('article', { name: /^Personnage/ })).toHaveCount(3);
  await page.getByRole('checkbox', { name: 'Sélectionner Léa' }).check();
  await page.getByRole('checkbox', { name: 'Sélectionner L.' }).check();
  await page.getByRole('button', { name: 'Fusionner' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fusionner' }).click();
  await expect(page.getByRole('article', { name: /^Personnage/ })).toHaveCount(2);
  await expect(lea).toContainText('5 plans, 3 scènes');
  await expect(lea.getByLabel('Autres noms de Léa')).toHaveValue('L.');
});
