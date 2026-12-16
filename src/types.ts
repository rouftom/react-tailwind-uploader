import type { FileRejection, ImageDimensions } from './validation'

/** Cycle de vie d'un fichier retenu dans la liste. */
export type UploadStatus =
  'queued' | 'uploading' | 'success' | 'error' | 'canceled'

/**
 * Un fichier de la liste, enrichi de son état de téléversement.
 *
 * `file` reste le `File` d'origine : le modèle ne le recopie pas, il l'accompagne.
 * `id` est stable pendant toute la vie de l'entrée (utile comme clé React et
 * pour retrouver une entrée après un changement de `defaultFiles`).
 */
export interface UploadFile<Result = unknown> {
  id: string
  file: File
  name: string
  size: number
  type: string
  /** Extension en minuscules, sans point (`png`, `pdf`). */
  extension: string
  status: UploadStatus
  /** Progression normalisée : `0` → `1`. */
  progress: number
  /** URL d'aperçu des images, créée et révoquée par le hook. */
  previewUrl?: string
  /** Valeur résolue par l'adaptateur (`uploadFile`). */
  result?: Result
  /** Message d'erreur d'un téléversement échoué. */
  error?: string
}

/** Ce que l'adaptateur reçoit pour piloter la progression et l'annulation. */
export interface UploadHelpers {
  /** Progression entre `0` et `1`. Les valeurs hors bornes sont ramenées. */
  onProgress: (progress: number) => void
  /** Abandonné par `cancel()` ou par le démontage du hook. */
  signal: AbortSignal
}

/**
 * Adaptateur de téléversement : `fetch`, `XMLHttpRequest`, SDK maison…
 *
 * Sans adaptateur, un fichier ajouté passe immédiatement en succès (progression
 * `1`) : c'est le comportement attendu d'une simple liste de fichiers.
 */
export type UploadAdapter<Result = unknown> = (
  file: File,
  helpers: UploadHelpers
) => Promise<Result>

export interface UseFileUploadOptions<Result = unknown> {
  /** Attribut `accept` de l'input : `image/*,.pdf`. */
  accept?: string
  allowedExtensions?: readonly string[]
  /** Taille maximale par fichier, en octets. */
  maxFileSize?: number
  /** Nombre maximal de fichiers dans la liste. */
  maxFiles?: number
  minImageDimensions?: ImageDimensions
  maxImageDimensions?: ImageDimensions
  uploadFile?: UploadAdapter<Result>
  /** Lancer le téléversement dès l'ajout. Défaut : `true`. */
  autoUpload?: boolean
  /** Téléversements simultanés. Défaut : `3`. */
  maxConcurrent?: number
  /** Liste initiale ; resynchronisée quand la prop change vraiment. */
  defaultFiles?: readonly File[]
  /** Créer des URL d'aperçu pour les images. Défaut : `true`. */
  preview?: boolean
  onFilesChange?: (files: UploadFile<Result>[]) => void
  onReject?: (rejections: FileRejection<File>[]) => void
  onUploadComplete?: (file: UploadFile<Result>) => void
  onUploadError?: (file: UploadFile<Result>) => void
}
