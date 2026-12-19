import { expect, test } from '@playwright/test';
import { createProject, SAMPLE_XLSX } from './helpers';

// Regression: the import dialog clipped its column list instead of scrolling.
test.use({ viewport: { width: 1200, height: 420 } });

test('a long dialog scrolls and keeps its buttons visible', async ({ page }) => {
  await createProject(page, 'Dialogue');
  await page.getByRole('button', { name: 'Importer une shotlist' }).first().click();
  await page.getByLabel('Fichier de shotlist').setInputFiles(SAMPLE_XLSX);
  const dialog = page.getByRole('dialog', { name: 'Importer une shotlist' });
  const body = dialog.locator('.modal-body');
  await expect(dialog.getByRole('table', { name: 'Correspondance des colonnes' })).toBeVisible();

  const box = (await dialog.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(420);
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

  const last = dialog.getByLabel('Destination de la colonne Durée de tournage (min)');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(dialog.getByRole('button', { name: 'Importer', exact: true })).toBeInViewport();
  await dialog.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('6 plans importés');
});
