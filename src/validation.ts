/** Code d'un refus de fichier ; le libellé est fourni par la couche i18n. */
export type ValidationCode =
  | 'file-too-large'
  | 'type-not-allowed'
  | 'extension-not-allowed'
  | 'too-many-files'
  | 'duplicate'
  | 'image-too-small'
  | 'image-too-large'

export interface ImageDimensions {
  width: number
  height: number
}

/** Ce dont la validation a besoin : un `File` en satisfait largement. */
export interface FileLike {
  name: string
  size: number
  type?: string
  lastModified?: number
}

export interface ValidationIssue {
  code: ValidationCode
  /** Valeurs pour le libellé (`{name}`, `{limit}`, `{width}`…). */
  params?: Record<string, string | number>
}

export interface ValidationOptions {
  /** Attribut `accept` : `image/*,.pdf,video/mp4`. */
  accept?: string
  /** Extensions autorisées, avec ou sans point, avec ou sans joker. */
  allowedExtensions?: readonly string[]
  /** Taille maximale par fichier, en octets. */
  maxFileSize?: number
  /** Nombre maximal de fichiers dans la liste (fichiers existants compris). */
  maxFiles?: number
  /** Dimensions minimales des images, en pixels. */
  minImageDimensions?: ImageDimensions
  /** Dimensions maximales des images, en pixels. */
  maxImageDimensions?: ImageDimensions
  /** Fichiers déjà présents, pour la détection de doublons. */
  existing?: readonly FileLike[]
}

export interface FileRejection<T extends FileLike = FileLike> {
  file: T
  issues: ValidationIssue[]
}

export interface ValidationResult<T extends FileLike = FileLike> {
  accepted: T[]
  rejected: FileRejection<T>[]
}

/**
 * Extension d'un nom de fichier, en minuscules et sans point.
 *
 * `archive.tar.gz` → `gz`, `.gitignore` → `''` (pas une extension), `notes.` →
 * `''`. Le chemin complet est accepté (`webkitRelativePath`).
 */
export function getExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name
  const dot = base.lastIndexOf('.')

  if (dot <= 0 || dot === base.length - 1) return ''

  return base.slice(dot + 1).toLowerCase()
}

/**
 * Nettoie une extension déclarée : `.PNG`, `png`, `*.png` et ` .png ` donnent
 * tous `png`. C'était la source des bugs v2 (`allowedExtensions={['.jpg']}`
 * refusait `photo.JPG`, `['png']` refusait `.png`).
 */
export function normalizeExtension(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\*\.?/, '')
    .replace(/^\.+/, '')
}

export function normalizeExtensions(values: readonly string[] = []): string[] {
  return [...new Set(values.map(normalizeExtension).filter(Boolean))]
}

/** Découpe un `accept` en types MIME et extensions. */
export function parseAccept(accept = ''): {
  types: string[]
  extensions: string[]
} {
  const types: string[] = []
  const extensions: string[] = []

  for (const part of accept.split(',')) {
    const value = part.trim().toLowerCase()

    if (value === '') continue

    if (value.startsWith('.')) extensions.push(value.slice(1))
    else if (value.includes('/')) types.push(value)
  }

  return { types, extensions }
}

/** Le fichier correspond-il à l'attribut `accept` ? */
export function matchesAccept(file: FileLike, accept = ''): boolean {
  const { types, extensions } = parseAccept(accept)

  if (types.length === 0 && extensions.length === 0) return true

  const type = (file.type ?? '').toLowerCase()

  if (type) {
    for (const candidate of types) {
      if (candidate === type) return true
      if (candidate.endsWith('/*') && type.startsWith(candidate.slice(0, -1))) {
        return true
      }
    }
  }

  return extensions.includes(getExtension(file.name))
}

/** Signature de doublon : même nom, même taille, même date de modification. */
export function fileSignature(file: FileLike): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified ?? ''}`
}

/** Refus d'un fichier, sans tenir compte du nombre déjà présent. */
export function validateFile(
  file: FileLike,
  options: ValidationOptions = {}
): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if (!matchesAccept(file, options.accept)) {
    issues.push({ code: 'type-not-allowed', params: { name: file.name } })
  }

  const allowed = normalizeExtensions(options.allowedExtensions)

  if (allowed.length > 0 && !allowed.includes(getExtension(file.name))) {
    issues.push({ code: 'extension-not-allowed', params: { name: file.name } })
  }

  if (options.maxFileSize !== undefined && file.size > options.maxFileSize) {
    issues.push({
      code: 'file-too-large',
      params: { name: file.name, limit: options.maxFileSize }
    })
  }

  return issues
}

/**
 * Valide une sélection entière : refus par fichier, doublons (y compris avec
 * `existing`) et plafond `maxFiles`. L'ordre d'entrée est conservé.
 */
export function validateFiles<T extends FileLike>(
  files: Iterable<T>,
  options: ValidationOptions = {}
): ValidationResult<T> {
  const accepted: T[] = []
  const rejected: FileRejection<T>[] = []
  const seen = new Set((options.existing ?? []).map(fileSignature))

  for (const file of files) {
    const issues = validateFile(file, options)
    const signature = fileSignature(file)

    if (seen.has(signature)) {
      issues.push({ code: 'duplicate', params: { name: file.name } })
    }

    const total = (options.existing?.length ?? 0) + accepted.length

    if (options.maxFiles !== undefined && total >= options.maxFiles) {
      issues.push({
        code: 'too-many-files',
        params: { name: file.name, limit: options.maxFiles }
      })
    }

    if (issues.length > 0) {
      rejected.push({ file, issues })
      continue
    }

    seen.add(signature)
    accepted.push(file)
  }

  return { accepted, rejected }
}

/** Contrôle des dimensions une fois l'image décodée. */
export function validateDimensions(
  dimensions: ImageDimensions,
  options: Pick<ValidationOptions, 'minImageDimensions' | 'maxImageDimensions'>
): ValidationIssue[] {
  const { width, height } = dimensions
  const min = options.minImageDimensions
  const max = options.maxImageDimensions

  if (min && (width < min.width || height < min.height)) {
    return [
      {
        code: 'image-too-small',
        params: {
          width,
          height,
          minWidth: min.width,
          minHeight: min.height
        }
      }
    ]
  }

  if (max && (width > max.width || height > max.height)) {
    return [
      {
        code: 'image-too-large',
        params: {
          width,
          height,
          maxWidth: max.width,
          maxHeight: max.height
        }
      }
    ]
  }

  return []
}

/**
 * Dimensions d'une image, sans dépendre du DOM quand c'est possible.
 *
 * `createImageBitmap` est disponible dans tous les navigateurs récents et dans
 * les workers ; sinon on retombe sur `Image` + `URL.createObjectURL`. Un
 * décodage impossible renvoie `null` : l'appelant décide de refuser ou non.
 */
export async function getImageDimensions(
  blob: Blob
): Promise<ImageDimensions | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob)
      const dimensions = { width: bitmap.width, height: bitmap.height }

      bitmap.close?.()

      return dimensions
    } catch {
      return null
    }
  }

  if (
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null
  }

  return new Promise<ImageDimensions | null>(resolve => {
    const url = URL.createObjectURL(blob)
    const image = new Image()

    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
      URL.revokeObjectURL(url)
    }
    image.onerror = () => {
      resolve(null)
      URL.revokeObjectURL(url)
    }
    image.src = url
  })
}
