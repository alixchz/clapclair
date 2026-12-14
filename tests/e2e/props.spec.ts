import { expect, test } from '@playwright/test';
import { createProject, goTo, importSample } from './helpers';

test('tracks props: merge, owner, loan and day checklist', async ({ page }, info) => {
  await createProject(page, 'Accessoires');
  await importSample(page, info.outputDir);
  await goTo(page, 'Accessoires');
  const grid = page.locator('table.props-grid');
  await expect(grid.locator('tbody tr')).toHaveCount(4);

  await grid.getByRole('checkbox', { name: 'Sélectionner Gants blancs' }).click();
  await grid.getByRole('checkbox', { name: 'Sélectionner Verre de champagne' }).click();
  await page.getByRole('button', { name: 'Fusionner' }).click();
  await page.getByLabel('Nom de l’objet fusionné').fill('Service à champagne');
  await page.getByRole('dialog').getByRole('button', { name: 'Fusionner' }).click();
  await expect(grid.locator('tbody tr')).toHaveCount(3);

  const row = grid.locator('tbody tr').filter({ has: page.locator('input[value="Service à champagne"]') });
  await row.getByLabel('Qui s’en occupe').fill('Sam');
  await row.getByLabel('Qui s’en occupe').press('Enter');
  await row.getByLabel('Provenance').selectOption('prêt');
  await row.getByLabel('Prêté par').fill('Tante Jo');
  await row.getByLabel('Prêté par').press('Enter');
  await row.getByLabel(/Statut de/).selectOption('onset');

  await page.getByRole('button', { name: /^À rendre/ }).click();
  await expect(grid.locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: /^Tous/ }).click();
  await page.getByLabel('Filtrer par responsable').selectOption('Sam');
  await expect(grid.locator('tbody tr')).toHaveCount(1);

  // Extracting again does not bring back merged items.
  await page.getByLabel('Filtrer par responsable').selectOption('');
  await page.getByRole('button', { name: 'Extraire des plans' }).click();
  await expect(page.getByRole('status')).toContainText('Rien de nouveau');
  await expect(grid.locator('tbody tr')).toHaveCount(3);
});
