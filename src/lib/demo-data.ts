import type { SheetData } from '../model/importer';

/** A small, made-up shot list used by unit and e2e tests. */
export const SAMPLE_HEADER = [
  'Séquence',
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
  [1, 1, 'Large', 'Cuisine', 'Léa\nTom', 'Léa entre et pose les clés sur la table.', 'Trousseau de clés', 6, 20, null],
  [null, 2, 'Serré', 'Cuisine', 'Léa', 'Léa regarde le téléphone.', 'Téléphone\nTrousseau de cles', 3, 10, null],
  [2, 3, 'Moyen', 'Salon', 'Tom', 'Tom sert deux verres.', 'Gants blancs\nVerre de champagne', 8, 15, null],
  [2, '4.a', 'Large', 'Salon', 'Léa / Tom', 'Ils trinquent.', 'Verre de champagne; gant blanc', 4, null, null],
  [2, '4.b', 'Serré', 'Rue', 'Léa', 'Souvenir : Léa ramasse les clés dans la rue.', 'Trousseau de clés', 5, 30, null],
  [3, 5, 'Insert', 'Cuisine', null, 'Les clés glissent de la table.', 'Trousseau de clés', 2, 5, null],
];

export function shotListSheet(): SheetData {
  return { name: 'Feuille 1', rows: [SAMPLE_HEADER, ...SAMPLE_ROWS] };
}
