# @rouftomb/uploader

Téléversement de fichiers pour React et Tailwind : validation centralisée,
dropzone (glisser-déposer + collage), progression **par fichier**, reprise,
annulation et 8 langues. Sans dépendance en dehors de React et
[`@rouftomb/core`](../core).

```bash
bun add @rouftomb/uploader
```

## Démarrage

```tsx
import { Uploader } from '@rouftomb/uploader'

;<Uploader
  title="Pièces jointes"
  description="Images et PDF, 5 MB maximum"
  accept="image/*,.pdf"
  maxFileSize={5 * 1024 * 1024}
  maxFiles={5}
  uploadFile={(file, { onProgress, signal }) =>
    post('/api/files', file, { onProgress, signal })
  }
  onUploadComplete={file => console.log('envoyé', file.result)}
  onReject={rejections => console.log('refusé', rejections)}
/>
```

`uploadFile` est un simple adaptateur : le paquet ne connaît ni `fetch` ni
l'URL de l'API. Sans adaptateur, sélectionner un fichier vaut succès immédiat —
utile pour une liste de pièces jointes locales.

## Validation

Tout passe par `validateFiles`, que le composant et le hook utilisent :

| Entrée                                         | Comportement                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `accept="image/*,.pdf"`                        | types MIME, jokers `*/*` et extensions ; un fichier au type MIME vide est accepté sur son extension  |
| `allowedExtensions={['.PNG', 'png', '*.png']}` | normalisés en `png` ; la casse, le point, le joker et les espaces sont tolérés                       |
| `maxFileSize`                                  | en octets, comparaison stricte ; la limite égale passe                                               |
| `maxFiles`                                     | compte **les fichiers déjà présents** dans la liste                                                  |
| `minImageDimensions` / `maxImageDimensions`    | après décodage (`createImageBitmap`, repli `Image`) ; un décodage impossible n'entraîne pas de refus |
| doublons                                       | même nom + même taille + même `lastModified`, y compris contre les fichiers déjà dans la liste       |

Un refus n'entre jamais dans la liste : `onReject` reçoit `{ file, issues }`, et
`issues` porte un `code` (`file-too-large`, `type-not-allowed`,
`extension-not-allowed`, `too-many-files`, `duplicate`, `image-too-small`,
`image-too-large`) avec ses paramètres. Les libellés sont fournis par
`describeIssue(issue, t, locale)`.

```ts
import {
  validateFiles,
  normalizeExtensions,
  describeIssue
} from '@rouftomb/uploader'

const { accepted, rejected } = validateFiles(files, {
  accept: 'image/*',
  allowedExtensions: normalizeExtensions(['.PNG']),
  maxFileSize: 2 * 1024 * 1024,
  existing: currentFiles
})
```

## API headless

`useFileUpload` gère l'état, la validation, les aperçus et les téléversements ;
`Uploader` n'est que son habillage.

```tsx
const upload = useFileUpload({
  accept: 'image/*',
  maxFiles: 3,
  autoUpload: false,
  uploadFile: (file, { onProgress, signal }) =>
    post('/api/files', file, { onProgress, signal })
})

upload.addFiles(event.target.files) // async : validation + dimensions
upload.files // UploadFile[] : status, progress, previewUrl, result
upload.uploadAll() // met la file en route
upload.retry(id) / upload.cancel(id) // après un échec / pendant l'envoi
upload.removeFile(id) / upload.clear()
upload.progress // 0 → 1, moyenne de la liste
upload.isUploading // au moins un envoi en cours
upload.hasPending // au moins un fichier en attente
```

Chaque entrée est identifiée par un `id` stable (`string`), y compris quand
`defaultFiles` change : les fichiers toujours présents gardent leur `id` et leur
progression.

### Adaptateur

```ts
type UploadAdapter<Result> = (
  file: File,
  helpers: { onProgress: (value: number) => void; signal: AbortSignal }
) => Promise<Result>
```

`onProgress` accepte `0` → `1` (les valeurs hors bornes sont ramenées),
`signal` est abandonné par `cancel()`, `removeFile()` et au démontage. La valeur
résolue est exposée dans `file.result`.

Options : `autoUpload` (défaut `true`), `maxConcurrent` (défaut `3`),
`preview` (défaut `true`, URL d'aperçu créée/révoquée par le hook),
`defaultFiles`, `onFilesChange`, `onReject`, `onUploadComplete`,
`onUploadError`.

## Traductions

Huit locales : `fr`, `en`, `de`, `es`, `ar`, `ja`, `ko`, `zh`. La locale par
défaut est l'anglais, comme le reste de la gamme.

```tsx
<Uploader locale="fr" />
```

Les libellés vivent dans `@rouftomb/core`
(`UPLOADER_MESSAGES`, `getUploaderMessages`) :

- `<TranslatorContext>` de l'application gagne (surcharges comprises) ;
- puis le dictionnaire de l'uploader ;
- puis la clé brute.

Hors composant, `createUploaderTranslator(locale, overrides)` fournit le même
traducteur :

```ts
const t = createUploaderTranslator('fr', { dropZone: 'Déposez ici' })
t('dropZone') // « Déposez ici »
t('fileTooLarge', { name: 'a.pdf', limit: '5 MB' })
```

## Styling

Classes utilitaires et tokens `--rt-*` en valeurs arbitraires, avec repli en dur
(`var(--rt-color-primary, #2563eb)`) : les composants restent lisibles sans
thème. Aucun CSS précompilé n'est livré.

Avec Tailwind v4, ajouter la source du paquet construit :

```css
@import 'tailwindcss';
@source '../node_modules/@rouftomb/uploader/dist';
```

Les tokens s'injectent avec `tokensToCssText(createTokens({…}))` (voir
`@rouftomb/core`). Toutes les parties stylées acceptent `className` :
`className`, `dropZoneClassName`, `listClassName`, et `renderFile` remplace le
contenu d'une ligne (les boutons retirer/réessayer/annuler restent gérés).

`layout` choisit la disposition des pièces jointes : `list` (défaut, une ligne
par fichier) ou `cards` (cartes sur une, deux ou trois colonnes selon la
largeur, aperçu pleine largeur quand une vignette existe).

```tsx
<Uploader layout="cards" preview />
```

## Accessibilité

- la zone de dépôt expose un vrai `<button>` « Parcourir » (le clic sur la zone
  fait la même chose, mais le clavier passe par le bouton) ;
- les refus arrivent dans une région `role="alert"` ;
- la progression est un `role="progressbar"` nommé par le fichier
  (`aria-valuemin/max/now`) ;
- chaque action a un nom accessible (`Retirer notes.txt`, `Réessayer`…) ;
- le composant est audité avec axe dans les tests (`color-contrast` excepté,
  happy-dom ne peignant rien).

## Migration depuis `react-mui-fileuploader` 0.5

L'API est volontairement plus petite : les props MUI (`PaperProps`,
`bannerProps`…) n'ont pas d'équivalent.

| v0.5                                               | `@rouftomb/uploader`                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `acceptedType`                                     | `accept`                                                             |
| `allowedExtensions` (buggé sur `.jpg`/`JPG`)       | `allowedExtensions`, normalisé                                       |
| `maxFileSize`                                      | `maxFileSize` (octets, identique)                                    |
| `maxUploadFiles`                                   | `maxFiles`                                                           |
| `maxFilesContainerHeight` / `filesContainerHeight` | `listClassName`                                                      |
| `buttonLabel` / `header` / `title`                 | libellés i18n, surchargés par `TranslatorContext`                    |
| `defaultFiles` (non resynchronisés)                | `defaultFiles` resynchronisés                                        |
| `onFilesChange`                                    | `onFilesChange` (entrées enrichies : `status`, `progress`, `result`) |
| `onError`                                          | `onReject` + `describeIssue`                                         |
| `getBase64` / `imageSrc`                           | plus d'équivalent : utiliser `file.result` de l'adaptateur           |
| —                                                  | `uploadFile`, `autoUpload`, `maxConcurrent`, `useFileUpload`         |

## Limites connues

- Pas de réordonnancement par glisser-déposer dans la liste (l'ordre est celui
  de sélection).
- Pas d'envoi par morceaux ni de reprise réseau : l'adaptateur décide.
- Les aperçus ne sont pas générés côté serveur ; en SSR, `previewUrl` n'existe
  qu'après le montage.
