import { expect, test, type Locator, type Page } from '@playwright/test';
import { goTo, openDemo } from './helpers';

const width = async (l: Locator) => (await l.boundingBox())!.width;

async function drag(page: Page, gutter: Locator, dx: number) {
  const b = (await gutter.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 100);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + dx / 2, b.y + 100);
  await page.mouse.move(b.x + b.width / 2 + dx, b.y + 100);
  await page.mouse.up();
}

test('shooting panes can be resized, the widths are kept and can be reset', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  const list = page.getByRole('region', { name: 'Plans à tourner' });
  const journal = page.getByRole('region', { name: 'Journal des prises' });
  const w0 = await width(list);
  const j0 = await width(journal);

  await drag(page, page.getByRole('separator', { name: 'Largeur de la liste des plans' }), 120);
  expect(await width(list)).toBeCloseTo(w0 + 120, -1);
  // The journal divider resizes the pane on its right: dragging left widens it.
  await drag(page, page.getByRole('separator', { name: 'Largeur du journal' }), -80);
  expect(await width(journal)).toBeCloseTo(j0 + 80, -1);

  await page.reload();
  expect(await width(list)).toBeCloseTo(w0 + 120, -1);
  expect(await width(journal)).toBeCloseTo(j0 + 80, -1);

  await page.getByRole('separator', { name: 'Largeur de la liste des plans' }).dblclick();
  expect(await width(list)).toBeCloseTo(w0, -1);

  // Keyboard: arrows move the divider by 20 px.
  const g = page.getByRole('separator', { name: 'Largeur du journal' });
  await g.focus();
  await page.keyboard.press('ArrowLeft');
  expect(await width(journal)).toBeCloseTo(j0 + 100, -1);
});

test('panes never squeeze the main one below its minimum', async ({ page }) => {
  await openDemo(page);
  await goTo(page, 'Tournage');
  await drag(page, page.getByRole('separator', { name: 'Largeur de la liste des plans' }), 2000);
  expect(await width(page.getByRole('region', { name: 'Plan en cours' }))).toBeGreaterThanOrEqual(318);
});

test('planning and breakdown dividers resize their panes', async ({ page }) => {
  await openDemo(page);
  const pool = page.getByRole('region', { name: 'Plans à placer' });
  const p0 = await width(pool);
  await drag(page, page.getByRole('separator', { name: 'Largeur des plans à placer' }), -150);
  expect(await width(pool)).toBeCloseTo(p0 - 150, -1);

  await goTo(page, 'Découpage');
  await page.getByRole('button', { name: 'Ouvrir le plan 3' }).click();
  const panel = page.getByRole('complementary', { name: 'Plan 3' });
  const s0 = await width(panel);
  await drag(page, page.getByRole('separator', { name: 'Largeur de la fiche du plan' }), -100);
  expect(await width(panel)).toBeCloseTo(s0 + 100, -1);
});
