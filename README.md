# ClapClair

ClapClair aide une équipe de tournage amateur à passer du tableur de découpage au montage, sans rien perdre en route.

- **Découpage** : la shotlist dans l’ordre du film, avec le statut de chaque plan (à tourner, commencé, dans la boîte, abandonné), les prises et la journée où il est prévu.
- **Import personnalisable** : tu importes ton tableur (.xlsx ou .csv, y compris un export Google Sheets) et tu choisis à quelle propriété correspond chaque colonne. Les propriétés sont typées (texte, texte long, nombre, choix, liste, case à cocher) et peuvent avoir un rôle (action, réplique, personnages, accessoires, lieu…) qui les rend utiles dans les autres vues. Réimporter une version corrigée conserve les prises déjà notées.
- **Planning** : ordre de tournage simple, ou planning horaire calculé à partir du temps de tournage estimé de chaque plan. Tri, regroupement (par lieu, par valeur de plan…) et sélection multiple pour placer d’un coup tous les plans d’un même décor ; glisser-déposer entre les journées ; blocs de pause, repas, installation.
- **Accessoires et matériel** : liste extraite de la colonne accessoires, puis nettoyée à la main (renommer, fusionner les doublons). Pour chaque objet : qui s’en occupe, provenance (achat, prêt, location…), statut (à trouver, en cours, trouvé, sur le tournage, rendu), rangement. Filtre « nécessaires pour telle journée » et « à rendre ».
- **Tournage** : suit le planning du jour. Un bouton (ou la touche N) lance une prise ; les noms de fichiers de chaque caméra et enregistreur sont calculés à partir d’un journal d’événements (formatage de carte, faux départ, recalage), ce qui permet de corriger un oubli après coup. Contrôles réguliers du numéro affiché sur l’appareil, avec aide à la correction en cas d’écart.
- **Exports** : CSV de métadonnées pour DaVinci Resolve (une ligne par fichier : plan, prise, bonne prise, commentaires), classeur xlsx (découpage, planning, accessoires, journal), sauvegarde .json.

Tout fonctionne **dans le navigateur, sans compte ni serveur** : les données restent sur l’appareil (IndexedDB) et l’app marche **hors connexion** une fois chargée (service worker). Pour changer d’appareil, sauvegarde le tournage et ouvre le fichier sur l’autre.

## Démarrer

```bash
npm install
npm run dev        # http://localhost:5173
```

Sur la page d’accueil, « Essayer avec un exemple » crée un petit tournage fictif.

## Tests

```bash
npm test           # tests unitaires (Vitest) de la logique : numérotation, import, planning, accessoires
npm run test:e2e   # tests de bout en bout (Playwright) sur ordinateur et téléphone
npm run check      # types + unitaires + e2e
```

Les tests e2e construisent l’app et la servent sur le port 4173. Au premier lancement : `npx playwright install chromium`.

## Déployer

Le workflow `.github/workflows/ci.yml` lance les tests à chaque push et publie l’app sur GitHub Pages depuis `main` (Settings, Pages, Source : GitHub Actions). N’importe quel hébergement statique convient : `npm run build` produit le dossier `dist/`.

## Organisation du code

```
src/model/     logique pure, sans React, testée unitairement
  types.ts       modèle de données (un tournage = un document JSON)
  numbering.ts   noms de fichiers dérivés du journal des prises
  importer.ts    import de tableur et correspondance des colonnes
  schedule.ts    statuts, horaires du planning
  props.ts       extraction et fusion des accessoires
  ops.ts         mutations (lancer une prise, planifier, supprimer…)
  exports.ts     CSV Resolve et contenu du classeur
src/store/     état (zustand), persistance IndexedDB, annuler/rétablir
src/views/     une vue par onglet
src/components/ éléments partagés (fenêtres, prises, appareils)
tests/unit/    Vitest
tests/e2e/     Playwright
```

Voir [CONTRIBUTING.md](CONTRIBUTING.md) pour contribuer et [ROADMAP.md](ROADMAP.md) pour les pistes.

## Licence

MIT
