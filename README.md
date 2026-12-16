# @rouftomb/uploader

File upload for React and Tailwind: centralised validation, dropzone (drag and
drop + paste), **per-file** progress, retry, cancel and 8 languages. No dependency
apart from React and [`@rouftomb/core`](../core).

```bash
bun add @rouftomb/uploader
```

## Getting started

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

`uploadFile` is a simple adapter: the package knows neither `fetch` nor the API
URL. Without an adapter, selecting a file means immediate success - useful for a
list of local attachments.

## Validation

Everything goes through `validateFiles`, used by the component and the hook:

| Input                                         | Behaviour                                                                                            |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `accept="image/*,.pdf"`                        | MIME types, `*/*` wildcards and extensions; a file with an empty MIME type is accepted on its extension |
| `allowedExtensions={['.PNG', 'png', '*.png']}` | normalised to `png`; case, dot, wildcard and spaces are tolerated                                    |
| `maxFileSize`                                  | in bytes, strict comparison; the equal limit passes                                                  |
| `maxFiles`                                     | counts **the files already in the list**                                                             |
| `minImageDimensions` / `maxImageDimensions`    | after decoding (`createImageBitmap`, `Image` fallback); an impossible decoding does not cause a rejection |
| duplicates                                     | same name + same size + same `lastModified`, including against the files already in the list         |

A rejection never enters the list: `onReject` receives `{ file, issues }`, and
`issues` carries a `code` (`file-too-large`, `type-not-allowed`,
`extension-not-allowed`, `too-many-files`, `duplicate`, `image-too-small`,
`image-too-large`) with its parameters. The labels are provided by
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

## Headless API

`useFileUpload` handles the state, the validation, the previews and the uploads;
`Uploader` is only its shell.

```tsx
const upload = useFileUpload({
  accept: 'image/*',
  maxFiles: 3,
  autoUpload: false,
  uploadFile: (file, { onProgress, signal }) =>
    post('/api/files', file, { onProgress, signal })
})

upload.addFiles(event.target.files) // async: validation + dimensions
upload.files // UploadFile[]: status, progress, previewUrl, result
upload.uploadAll() // starts the queue
upload.retry(id) / upload.cancel(id) // after a failure / during the upload
upload.removeFile(id) / upload.clear()
upload.progress // 0 → 1, average of the list
upload.isUploading // at least one upload in progress
upload.hasPending // at least one file waiting
```

Each entry is identified by a stable `id` (`string`), including when
`defaultFiles` changes: the files still present keep their `id` and their
progress.

### Adapter

```ts
type UploadAdapter<Result> = (
  file: File,
  helpers: { onProgress: (value: number) => void; signal: AbortSignal }
) => Promise<Result>
```

`onProgress` accepts `0` → `1` (out-of-range values are clamped), `signal` is
aborted by `cancel()`, `removeFile()` and on unmount. The resolved value is
exposed in `file.result`.

Options: `autoUpload` (default `true`), `maxConcurrent` (default `3`),
`preview` (default `true`, preview URL created/revoked by the hook),
`defaultFiles`, `onFilesChange`, `onReject`, `onUploadComplete`, `onUploadError`.

## Translations

Eight locales: `fr`, `en`, `de`, `es`, `ar`, `ja`, `ko`, `zh`. The default locale
is English, like the rest of the line.

```tsx
<Uploader locale="fr" />
<Uploader messages={{ dropZone: 'Drop your invoice here' }} />
```

The `messages` prop merges partial overrides with the dictionary of the
locale, so a single label can be replaced without retranslating the rest.

The labels live in `@rouftomb/core` (`UPLOADER_MESSAGES`, `getUploaderMessages`):

- the application `<TranslatorContext>` wins (overrides included);
- then the uploader dictionary;
- then the raw key.

Outside a component, `createUploaderTranslator(locale, overrides)` provides the
same translator:

```ts
const t = createUploaderTranslator('fr', { dropZone: 'Déposez ici' })
t('dropZone') // « Déposez ici »
t('fileTooLarge', { name: 'a.pdf', limit: '5 MB' })
```

## Styling

Utility classes and `--rt-*` tokens as arbitrary values, with a hard-coded
fallback (`var(--rt-color-primary, #2563eb)`): the components stay readable
without a theme. No precompiled CSS is shipped.

With Tailwind v4, add the source of the built package:

```css
@import 'tailwindcss';
@source '../node_modules/@rouftomb/uploader/dist';
```

The tokens are injected with `tokensToCssText(createTokens({…}))` (see
`@rouftomb/core`). Every styled part accepts `className`: `className`,
`dropZoneClassName`, `listClassName`, and `renderFile` replaces the content of a
row (the remove/retry/cancel buttons remain handled).

`layout` chooses the arrangement of the attachments: `list` (default, one row per
file) or `cards` (cards on one, two or three columns depending on the width,
full-width preview when a thumbnail exists).

```tsx
<Uploader layout="cards" preview />
```

## Accessibility

- the drop zone exposes a real "Browse" `<button>` (clicking the zone does the
  same, but the keyboard goes through the button);
- rejections arrive in a `role="alert"` region;
- progress is a `role="progressbar"` named by the file (`aria-valuemin/max/now`);
- each action has an accessible name ("Remove notes.txt", "Retry"...);
- the component is audited with axe in the tests (`color-contrast` excepted,
  happy-dom paints nothing).

## Known limitations

- No drag-and-drop reordering in the list (the order is the selection order).
- No chunked upload nor network resume: the adapter decides.
- Previews are not generated server-side; in SSR, `previewUrl` only exists after
  mount.

## License

MIT (c) rouftom
