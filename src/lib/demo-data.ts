import type { SheetData } from '../model/importer';

/** A small, made-up shot list used by unit and e2e tests. */
export const SAMPLE_HEADER = [
  'Numéro du plan',
  'Valeur',
  'Lieu',
  'Personnages',
  'Action',
  'Accessoires',
  'Durée à l’écran (s)',
  'Durée de tournage (min)',
  'Prise 1',
];

export const SAMPLE_ROWS: (string | number | null)[][] = [
  [1, 'Large', 'Cuisine', 'Léa\nTom', 'Léa entre et pose les clés sur la table.', 'Trousseau de clés', 6, 20, null],
  [2, 'Serré', 'Cuisine', 'Léa', 'Léa regarde le téléphone.', 'Téléphone\nTrousseau de cles', 3, 10, null],
  [3, 'Moyen', 'Salon', 'Tom', 'Tom sert deux verres.', 'Gants blancs\nVerre de champagne', 8, 15, null],
  ['4.a', 'Large', 'Salon', 'Léa\nTom', 'Ils trinquent.', 'Verre de champagne; gant blanc', 4, null, null],
  ['4.b', 'Serré', 'Salon', 'Tom', 'Tom sourit.', null, 2, null, null],
  [5, 'Insert', 'Cuisine', null, 'Les clés glissent de la table.', 'Trousseau de clés', 2, 5, null],
];

export function shotListSheet(): SheetData {
  return { name: 'Feuille 1', rows: [SAMPLE_HEADER, ...SAMPLE_ROWS] };
}
