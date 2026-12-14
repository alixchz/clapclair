# Pistes

## Suivre le tournage depuis un autre appareil

Aujourd’hui chaque appareil a ses propres données ; on passe de l’un à l’autre par une sauvegarde .json. Options pour aller plus loin, de la plus simple à la plus complète :

1. **Lecture seule par QR code** : l’ordinateur du scripte génère un instantané compressé dans un lien ou un QR code ; un téléphone l’ouvre pour consulter le planning et l’état des plans. Aucun serveur, mais pas de mise à jour en direct.
2. **Synchronisation locale pair à pair** (Yjs + WebRTC) : les appareils sur le même réseau, ou partage de connexion, se synchronisent sans serveur central ; il faut un petit serveur de signalisation, gratuit à héberger. Fonctionne sans internet si le serveur de signalisation tourne sur le portable du plateau.
3. **Compte et serveur** (PocketBase sur un petit VPS, ou Supabase en offre gratuite) : tournages partagés avec identifiant et mot de passe. Le modèle local-first actuel reste la base : on travaille hors ligne, on synchronise au retour du réseau. Le modèle de données (un journal d’événements horodatés) se prête bien à une fusion sans conflit.

## Pré-production

- **Dépouillement par personnage** : jours de présence de chaque comédien, feuille de service générée à partir du planning (heure d’arrivée, lieu, plans, accessoires, contacts).
- **Lieux** : adresse, contact, contraintes (horaires, bruit, électricité), photos de repérage.
- **Équipe et contacts**, avec rôle et disponibilités.
- **Storyboard** : une image par plan (photo ou croquis), affichée au tournage.
- **Budget** : coût des accessoires achetés, remboursements entre membres de l’équipe.

## Tournage

- **Raccords** : photo de référence et notes de continuité par plan (costume, position des objets).
- **Timecode / horodatage** : rapprocher les fichiers réels de l’heure des prises pour vérifier la numérotation au dérushage.
- **Rapport de fin de journée** : plans tournés, retard sur le planning, accessoires à rendre.

## Post-production

- **Import des fichiers réels** : lire un export de la Media Pool (ou la liste des fichiers d’une carte) et signaler automatiquement les écarts de numérotation grâce aux dates de création.
- **Export FCPXML / EDL** pour créer une timeline de sélection des bonnes prises dans Resolve.
- **Suivi du montage** : statut par séquence (dérushée, montée, étalonnée, mixée).
