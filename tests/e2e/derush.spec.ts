import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { goTo, openDemo } from './helpers';

const T0 = new Date('2026-12-19T10:00:00+01:00').getTime();
const at = (min: number) => T0 + min * 60000;

/** Launch a take of the current shot at a given minute. */
async function takeAt(page: Page, min: number) {
  await page.clock.setFixedTime(new Date(at(min)));
  await page.getByRole('button', { name: /Lancer une prise/ }).click();
}
function folder(name: string, files: [string, number][]): string {
  const root = join(mkdtempSync(join(tmpdir(), 'clapclair-')), name);
  mkdirSync(root, { recursive: true });
  for (const [f, min] of files) {
    const path = join(root, f);
    writeFileSync(path, 'x'.repeat(10 + Math.round(min)) + f);
    utimesSync(path, new Date(at(min)), new Date(at(min)));
  }
  return root;
}
const cam = (n: number) => `C000${n}.MP4`;

test('a folder is matched with the log, doubts are cleared, the shot turns Dérushé', async ({ page }) => {
  await page.clock.setFixedTime(new Date(at(0)));
  await openDemo(page);
  await goTo(page, 'Tournage');
  // Only the camera rolls.
  await page.locator('.rolls').getByRole('button', { name: 'Son' }).click();
  for (const m of [0, 4, 9, 20]) await takeAt(page, m);
  await page.getByRole('button', { name: /Dans la boîte, plan suivant/ }).click();

  await goTo(page, 'Dérushage');
  // A file nobody noted at 6 min, and no file for the take at 20 min; a thumbnail to leave out.
  const dir = folder('CARTE_A', [[cam(1), 0.05], [cam(2), 4.05], [cam(3), 6], [cam(4), 9.05], ['C0001.XML', 0]]);
  await page.getByLabel('Nouveau dérush Cam A').setInputFiles(dir);
  await expect(page.getByRole('status')).toContainText('4 fichiers lus, 1 autre fichier laissé de côté');
  const table = page.getByRole('table', { name: 'Fichiers du dérush' });
  const row = (name: string) => table.getByRole('row', { name, exact: true });
  await expect(row(cam(1))).toContainText('Correspond');
  await expect(row(cam(3))).toContainText('Fichier en trop');
  await expect(row(cam(4)).first()).toContainText('à cause de C0003.MP4');
  await expect(page.getByRole('button', { name: 'Enregistrer le dérush' })).toBeDisabled();

  // Forgotten empty take: the following file falls back into place.
  await row(cam(3)).getByRole('button', { name: 'Clarifier' }).click();
  await page.getByRole('button', { name: /Prise à blanc oubliée/ }).click();
  await expect(row(cam(3))).toContainText('Prise vide oubliée, ajoutée');
  await expect(row(cam(4))).toContainText('Correspond');

  // The last take was noted by mistake.
  await row('C0005.MP4 attendu').getByRole('button', { name: 'Clarifier' }).click();
  await page.getByRole('button', { name: /Prise notée à tort/ }).click();
  await expect(row('C0005.MP4 attendu')).toContainText('notée à tort, retirée');

  // Notes can be edited from here.
  await row(cam(2)).getByRole('button', { name: /prise 2/ }).click();
  await page.getByLabel('Commentaire pour le montage').fill('regard caméra');
  await page.getByRole('dialog', { name: 'Prise' }).getByRole('button', { name: 'Fermer' }).click();
  await expect(row(cam(2))).toContainText('regard caméra');

  // Statuses follow as files get validated.
  await row(cam(1)).getByRole('button', { name: 'Valider' }).click();
  await goTo(page, 'Découpage');
  await expect(page.locator('table.grid tr.st-done')).toHaveCount(1);
  await goTo(page, 'Dérushage');
  await page.getByRole('button', { name: /CARTE_A/ }).first().click();
  await page.getByRole('button', { name: 'Valider les 2 fichiers sûrs' }).click();
  await page.getByRole('button', { name: 'Enregistrer le dérush' }).click();
  const dev = page.getByRole('region', { name: 'Dérushage Cam A' });
  await expect(dev).toContainText('Traité');
  await expect(dev).toContainText('Les 3 prises sont dérushées.');
  await goTo(page, 'Découpage');
  await expect(page.locator('table.grid tr.st-derushed')).toHaveCount(1);
  await goTo(page, 'Timeline');
  await expect(page.getByTestId('tl-derushed')).toContainText('Dérushé');

  // Same folder again: nothing new.
  await goTo(page, 'Dérushage');
  await page.getByLabel('Nouveau dérush Cam A').setInputFiles(dir);
  await expect(page.getByRole('status')).toContainText('déjà dans un dérush');
});

test('real file names replace the computed ones in the Resolve export', async ({ page }) => {
  await page.clock.setFixedTime(new Date(at(0)));
  await openDemo(page);
  await goTo(page, 'Tournage');
  await page.locator('.rolls').getByRole('button', { name: 'Son' }).click();
  for (const m of [0, 4, 9]) await takeAt(page, m);
  await goTo(page, 'Dérushage');
  const dir = folder('DCIM', [['MVI_0001.MP4', 0], ['MVI_0002.MP4', 4], ['MVI_0003.MP4', 7], ['MVI_0004.MP4', 9]]);
  await page.getByLabel('Nouveau dérush Cam A').setInputFiles(dir);
  // Forgotten take, on both devices.
  await page.getByRole('row', { name: 'MVI_0003.MP4' }).getByRole('button', { name: 'Clarifier' }).click();
  await page.getByRole('button', { name: /Vraie prise oubliée/ }).click();
  await page.getByLabel('Plan filmé').selectOption({ label: '5' });
  await page.getByRole('button', { name: 'Ajouter la prise' }).click();
  await expect(page.getByRole('row', { name: 'MVI_0003.MP4' })).toContainText('Prise oubliée, ajoutée');
  await page.getByRole('button', { name: 'Valider les 3 fichiers sûrs' }).click();
  await page.getByRole('button', { name: 'Fichier' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter pour DaVinci Resolve/ }).click();
  const csv = readFileSync(await (await dl).path(), 'utf8');
  expect(csv).toContain('MVI_0003.MP4,Cam A,3,P5,1,');
  expect(csv).toContain('MVI_0004.MP4,Cam A,1,P1,3,');
  expect(csv).not.toContain('C0001.MP4');
});

test('a camera not ticked: the take of that moment is offered, and the rush can start over', async ({ page }) => {
  await page.clock.setFixedTime(new Date(at(0)));
  await openDemo(page);
  await goTo(page, 'Tournage');
  const rolls = page.locator('.rolls');
  // Sound only at first, then both, though the camera had stopped.
  await rolls.getByRole('button', { name: 'Cam A' }).click();
  for (const m of [0, 4]) await takeAt(page, m);
  await rolls.getByRole('button', { name: 'Cam A' }).click();
  for (const m of [40, 43]) await takeAt(page, m);
  await goTo(page, 'Dérushage');
  // Times in the names, file dates an hour off.
  const dir = folder('ZENITHAL', [['VID_20261219_100003_00_049.mp4', 60], ['VID_20261219_100402_00_050.mp4', 64]]);
  await page.getByLabel('Nouveau dérush Cam A').setInputFiles(dir);
  const table = page.getByRole('table', { name: 'Fichiers du dérush' });
  const first = table.getByRole('row', { name: 'VID_20261219_100003_00_049.mp4' });
  await expect(first).toContainText('10:00:03');
  await expect(first).toContainText('une prise a eu lieu à ce moment-là');
  await first.getByRole('button', { name: 'Clarifier' }).click();
  await page.getByRole('button', { name: /Plan 1, prise 1/ }).click();
  await expect(first).toContainText('Rattaché à la prise');
  // Both times side by side: the file's and the one noted in ClapClair.
  await expect(first.getByRole('cell').nth(0)).toContainText('10:00:03');
  await expect(first.getByRole('cell').nth(1)).toHaveText('10:00:00fichier +3 s');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  // Both wrong takes cleared at once.
  await table.getByRole('row', { name: /attendu/ }).first().getByRole('button', { name: 'Clarifier' }).click();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '2.png' });
  await page.getByRole('button', { name: /n’a tourné sur aucune des 2 prises/ }).click();
  await expect(table.getByText('Cam A n’a pas tourné')).toHaveCount(2);
  await page.getByRole('button', { name: 'Recommencer' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Recommencer' }).click();
  await expect(table.getByText('À vérifier')).toHaveCount(4);
});

test('files and takes left alone are offered in order, then confirmed at once', async ({ page }) => {
  await page.clock.setFixedTime(new Date(at(0)));
  await openDemo(page);
  await goTo(page, 'Tournage');
  await page.locator('.rolls').getByRole('button', { name: 'Son' }).click();
  for (const m of [40, 43, 47]) await takeAt(page, m);
  await goTo(page, 'Dérushage');
  const dir = folder('ZENITHAL', [['VID_20261219_100003_00_049.mp4', 0], ['VID_20261219_100402_00_050.mp4', 4]]);
  await page.getByLabel('Nouveau dérush Cam A').setInputFiles(dir);
  const table = page.getByRole('table', { name: 'Fichiers du dérush' });
  const first = table.getByRole('row', { name: 'VID_20261219_100003_00_049.mp4' });
  await expect(first).toContainText('Associé dans l’ordre d’enregistrement');
  await expect(first.getByRole('button', { name: /prise 1/ })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // The offer can be turned off.
  await page.getByLabel('Associer par ordre ce qui reste').uncheck();
  await expect(first).toContainText('Fichier en trop');
  await page.getByLabel('Associer par ordre ce qui reste').check();

  await first.getByRole('button', { name: 'Clarifier' }).click();
  await expect(page.getByRole('button', { name: /C’est bien cette prise/ })).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '2.png' });
  await page.getByRole('button', { name: 'Annuler', exact: true }).last().click();
  await page.getByRole('button', { name: 'Confirmer les 2 associations' }).click();
  await expect(table.getByText('Vérifié à la main')).toHaveCount(2);
  // The third take still has no file.
  await expect(table.getByText('À vérifier')).toHaveCount(1);
});
