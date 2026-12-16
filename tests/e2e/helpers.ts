import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

/**
 * The made-up sample shot list as a real .xlsx file. It is committed rather
 * than generated here: the e2e process must not load exceljs, whose CommonJS
 * dependencies crash some Node versions under Playwright's loader.
 * Regenerate with `npm run fixtures` (checked by tests/unit/fixtures.test.ts).
 */
export const SAMPLE_XLSX = fileURLToPath(new URL('../fixtures/shotlist.xlsx', import.meta.url));

export async function sampleXlsx(_dir?: string): Promise<string> {
  return SAMPLE_XLSX;
}

export async function createProject(page: Page, name = 'Test') {
  await page.goto('/');
  await page.getByLabel('Nom du tournage').fill(name);
  await page.getByRole('button', { name: 'Créer le tournage' }).click();
  await expect(page.getByRole('link', { name: 'Découpage', exact: true })).toHaveAttribute('aria-current', 'page');
}

export async function importSample(page: Page, dir: string) {
  const file = await sampleXlsx(dir);
  await page.getByRole('button', { name: 'Importer une shotlist' }).first().click();
  await page.getByLabel('Fichier de shotlist').setInputFiles(file);
  await expect(page.getByRole('table', { name: 'Correspondance des colonnes' })).toBeVisible();
  await page.getByRole('button', { name: 'Importer', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('6 plans importés');
}

export const goTo = (page: Page, view: string) => page.getByRole('link', { name: view, exact: true }).click();

export async function openDemo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Essayer avec un exemple' }).click();
  await expect(page.getByRole('link', { name: 'Planning', exact: true })).toHaveAttribute('aria-current', 'page');
}

/** Shot rows of the breakdown table (scene headings excluded). */
export const shotRows = (page: Page) => page.locator('table.grid tbody tr:not(.scene-head)');
