# @rouftomb/uploader

## 0.2.2

### Patch Changes

- 7218a7b: Déclarer `@rouftomb/core` avec une plage de versions publiable (`^0.3.0`) au
  lieu du protocole `workspace:^`, que npm ne réécrit pas à la publication : le
  paquet publié réclamait une dépendance inexistante sur le registre et
  l'installation échouait avec `EUNSUPPORTEDPROTOCOL`. Le lien vers le paquet du
  monorepo reste actif en développement, la version publiée satisfaisant la
  plage.

## 0.2.1

### Patch Changes

- Updated dependencies [b5319c9]
  - @rouftomb/core@0.3.0

## 0.2.0

### Minor Changes

- `Uploader` accepte une prop `messages`, fusionnée avec le dictionnaire de la
  locale, pour remplacer un libellé sans retraduire le reste.

### Patch Changes

- Updated dependencies
  - @rouftomb/core@0.2.1

## 0.1.0

### Minor Changes

- aef6b5b: Ajoute la prop `layout` : `list` (défaut) garde une ligne par fichier,
  `cards` range les pièces jointes en cartes sur une, deux ou trois colonnes
  selon la largeur. Une carte montre l'aperçu pleine largeur quand il existe,
  sinon une icône compacte, avec la progression et les actions.
- 4952d61: Première version de l'uploader Tailwind : validation centralisée (`accept`,
  extensions normalisées, taille, dimensions, plafond, doublons), zone de dépôt
  (glisser-déposer et collage), progression par fichier avec annulation et
  reprise via un adaptateur, aperçus, `defaultFiles` resynchronisé, API headless
  `useFileUpload` et messages en 8 langues.

### Patch Changes

- 71bff10: Remplace la bordure pointillée de la zone de dépôt par une bordure pleine :
  la cible du glisser-déposer reste lisible, sans le motif « à remplir » des
  formulaires papier.
- Updated dependencies [22657e8]
- Updated dependencies [308732d]
- Updated dependencies [fa2d4e0]
- Updated dependencies [4952d61]
- Updated dependencies [6755e9b]
- Updated dependencies [deced98]
  - @rouftomb/core@0.2.0
