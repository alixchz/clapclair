# Contribuer

Merci de ton intérêt ! Quelques repères :

- **La logique va dans `src/model/`**, sous forme de fonctions pures testées dans `tests/unit/`. Les composants React appellent ces fonctions via `useStore().update(draft => …)`, qui travaille sur une copie du tournage et gère l’annulation.
- **Ne stocke pas ce qui se calcule.** Les numéros de fichier, statuts et horaires sont dérivés du tournage à chaque rendu (`src/store/derived.ts`).
- **Un parcours utilisateur nouveau mérite un test e2e** dans `tests/e2e/`. Préfère les sélecteurs accessibles (`getByRole`, `getByLabel`) : ils testent aussi l’accessibilité.
- **Données de test** : n’utilise que des données fictives (`src/lib/demo-data.ts`), jamais une vraie shotlist.
- **Changement du modèle** : incrémente `SCHEMA_VERSION` et complète `migrate()` dans `src/model/factory.ts` pour que les anciennes sauvegardes s’ouvrent toujours.
- Interface en français ; code et commentaires en anglais.

Avant d’ouvrir une pull request : `npm run check`.
