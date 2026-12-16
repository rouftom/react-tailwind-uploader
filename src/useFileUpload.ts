import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type {
  FileRejection,
  ImageDimensions,
  ValidationIssue,
  ValidationResult
} from './validation'
import {
  getExtension,
  getImageDimensions,
  validateDimensions,
  validateFiles
} from './validation'
import type {
  UploadAdapter,
  UploadFile,
  UploadHelpers,
  UseFileUploadOptions
} from './types'

let counter = 0

function createId(): string {
  counter += 1

  return `file-${counter.toString(36)}-${Date.now().toString(36)}`
}

function toFileArray(input?: FileList | readonly File[] | null): File[] {
  if (!input) return []
  if (Array.isArray(input)) return [...input]

  return Array.from(input as ArrayLike<File>)
}

/** Même nom, même taille, même date : assez pour reconnaître un fichier. */
function signature(file: File): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`
}

function createEntry<Result>(file: File): UploadFile<Result> {
  return {
    id: createId(),
    file,
    name: file.name,
    size: file.size,
    type: file.type,
    extension: getExtension(file.name),
    status: 'queued',
    progress: 0
  }
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0

  return Math.min(1, Math.max(0, value))
}

function toErrorMessage(error: unknown): string | undefined {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message

  return undefined
}

/** Sans adaptateur, sélectionner vaut téléversement : succès immédiat. */
const defaultAdapter: UploadAdapter<unknown> = async () => undefined

async function dimensionIssues(
  file: File,
  options: UseFileUploadOptions<unknown>
): Promise<ValidationIssue[]> {
  const { minImageDimensions, maxImageDimensions } = options

  if (!minImageDimensions && !maxImageDimensions) return []
  if (!file.type.startsWith('image/')) return []

  const dimensions: ImageDimensions | null = await getImageDimensions(file)

  // Décodage impossible (format exotique, environnement sans canvas) : on ne
  // refuse pas un fichier sur une information qu'on n'a pas pu lire.
  if (!dimensions) return []

  return validateDimensions(dimensions, options)
}

export interface UseFileUploadResult<Result = unknown> {
  files: UploadFile<Result>[]
  /**
   * Valide puis ajoute une sélection. La promesse n'est asynchrone que pour le
   * contrôle des dimensions d'image ; les refus sont aussi renvoyés.
   */
  addFiles: (
    input?: FileList | readonly File[] | null
  ) => Promise<ValidationResult<File>>
  removeFile: (id: string) => void
  removeFiles: (ids: readonly string[]) => void
  clear: () => void
  /** Remet une entrée en file (`error`, `canceled`). */
  retry: (id: string) => void
  /** Interrompt un téléversement en cours ou en file. */
  cancel: (id: string) => void
  /** Met toute la liste en file. */
  uploadAll: () => void
  /** Progression moyenne de la liste, `0` → `1`. */
  progress: number
  isUploading: boolean
  /** Au moins une entrée attend son tour. */
  hasPending: boolean
}

/**
 * État de téléversement, sans rendu.
 *
 * Le hook ne connaît ni `fetch` ni `XMLHttpRequest` : il appelle l'adaptateur
 * `uploadFile(file, { onProgress, signal })`, ce qui laisse l'appelant maîtriser
 * l'authentification, l'URL et le format de réponse. Tout le reste (validation,
 * doublons, plafond, progression, annulation, reprise, aperçus) est géré ici.
 *
 * ```tsx
 * const upload = useFileUpload({
 *   accept: 'image/*',
 *   maxFileSize: 5 * 1024 * 1024,
 *   uploadFile: (file, { onProgress, signal }) =>
 *     post('/api/files', file, { onProgress, signal })
 * })
 * ```
 */
export function useFileUpload<Result = unknown>(
  options: UseFileUploadOptions<Result> = {}
): UseFileUploadResult<Result> {
  const optionsRef = useRef(options)
  optionsRef.current = options

  const initialFiles = options.defaultFiles ?? []
  const [files, setFiles] = useState<UploadFile<Result>[]>(() =>
    initialFiles.map(file => createEntry<Result>(file))
  )

  /**
   * Copie synchrone de la liste : `addFiles` enfile un téléversement dans le
   * même tick, avant que React n'ait appliqué le `setState`. Toutes les
   * mutations passent par `commit`, si bien que la ref ne diverge jamais.
   */
  const filesRef = useRef(files)

  const mountedRef = useRef(true)
  const previewsRef = useRef(new Map<string, string>())
  const controllersRef = useRef(new Map<string, AbortController>())
  const queueRef = useRef<{ id: string; file: File }[]>([])
  const activeRef = useRef(0)

  const commit = useCallback(
    (update: (prev: UploadFile<Result>[]) => UploadFile<Result>[]) => {
      const next = update(filesRef.current)

      filesRef.current = next
      setFiles(next)
    },
    []
  )

  const patch = useCallback(
    (id: string, next: Partial<UploadFile<Result>>) => {
      if (!mountedRef.current) return

      commit(prev =>
        prev.map(entry => (entry.id === id ? { ...entry, ...next } : entry))
      )
    },
    [commit]
  )

  const runUpload = useCallback(
    async (id: string, file: File) => {
      if (!mountedRef.current) return

      const adapter = (optionsRef.current.uploadFile ??
        defaultAdapter) as UploadAdapter<Result>
      const controller = new AbortController()

      controllersRef.current.set(id, controller)
      patch(id, { status: 'uploading', progress: 0, error: undefined })

      const helpers: UploadHelpers = {
        signal: controller.signal,
        onProgress: value => patch(id, { progress: clampProgress(value) })
      }

      const snapshot = () => filesRef.current.find(entry => entry.id === id)

      try {
        const result = await adapter(file, helpers)

        if (controller.signal.aborted) {
          patch(id, { status: 'canceled' })
          return
        }

        patch(id, { status: 'success', progress: 1, result })

        const entry = snapshot()

        if (entry) {
          optionsRef.current.onUploadComplete?.({
            ...entry,
            status: 'success',
            progress: 1,
            result
          })
        }
      } catch (error) {
        if (controller.signal.aborted) {
          patch(id, { status: 'canceled' })
          return
        }

        const message = toErrorMessage(error)

        patch(id, { status: 'error', error: message })

        const entry = snapshot()

        if (entry) {
          optionsRef.current.onUploadError?.({
            ...entry,
            status: 'error',
            error: message
          })
        }
      } finally {
        controllersRef.current.delete(id)
      }
    },
    [patch]
  )

  const pump = useCallback(() => {
    if (!mountedRef.current) return

    const limit = Math.max(1, optionsRef.current.maxConcurrent ?? 3)

    while (activeRef.current < limit) {
      const next = queueRef.current.shift()

      if (!next) break

      // Entrée retirée pendant qu'elle attendait son tour.
      if (!filesRef.current.some(entry => entry.id === next.id)) continue

      activeRef.current += 1
      void runUpload(next.id, next.file).finally(() => {
        activeRef.current = Math.max(0, activeRef.current - 1)
        pump()
      })
    }
  }, [runUpload])

  const enqueue = useCallback(
    (id: string, file: File) => {
      queueRef.current.push({ id, file })
      pump()
    },
    [pump]
  )

  const addFiles = useCallback(
    async (
      input?: FileList | readonly File[] | null
    ): Promise<ValidationResult<File>> => {
      const incoming = toFileArray(input)
      const opts = optionsRef.current

      const base = validateFiles(incoming, {
        accept: opts.accept,
        allowedExtensions: opts.allowedExtensions,
        maxFileSize: opts.maxFileSize,
        maxFiles: opts.maxFiles,
        existing: filesRef.current.map(entry => entry.file)
      })

      const accepted: File[] = []
      const rejected: FileRejection<File>[] = [...base.rejected]

      for (const file of base.accepted) {
        const issues = await dimensionIssues(
          file,
          opts as UseFileUploadOptions<unknown>
        )

        if (issues.length > 0) rejected.push({ file, issues })
        else accepted.push(file)
      }

      if (!mountedRef.current) return { accepted, rejected }

      if (accepted.length > 0) {
        const entries = accepted.map(file => createEntry<Result>(file))

        commit(prev => [...prev, ...entries])

        if (opts.autoUpload !== false) {
          for (const entry of entries) enqueue(entry.id, entry.file)
        }
      }

      if (rejected.length > 0) optionsRef.current.onReject?.(rejected)

      return { accepted, rejected }
    },
    [commit, enqueue]
  )

  const removeFile = useCallback(
    (id: string) => {
      controllersRef.current.get(id)?.abort()
      controllersRef.current.delete(id)
      queueRef.current = queueRef.current.filter(item => item.id !== id)
      commit(prev => prev.filter(entry => entry.id !== id))
    },
    [commit]
  )

  const removeFiles = useCallback(
    (ids: readonly string[]) => {
      const removed = new Set(ids)

      for (const id of ids) {
        controllersRef.current.get(id)?.abort()
        controllersRef.current.delete(id)
      }

      queueRef.current = queueRef.current.filter(item => !removed.has(item.id))
      commit(prev => prev.filter(entry => !removed.has(entry.id)))
    },
    [commit]
  )

  const clear = useCallback(() => {
    for (const controller of controllersRef.current.values()) {
      controller.abort()
    }

    controllersRef.current.clear()
    queueRef.current = []
    commit(() => [])
  }, [commit])

  const cancel = useCallback(
    (id: string) => {
      controllersRef.current.get(id)?.abort()
      controllersRef.current.delete(id)
      queueRef.current = queueRef.current.filter(item => item.id !== id)
      patch(id, { status: 'canceled', progress: 0 })
    },
    [patch]
  )

  const retry = useCallback(
    (id: string) => {
      const entry = filesRef.current.find(item => item.id === id)

      if (!entry) return
      if (entry.status === 'uploading' || entry.status === 'success') return

      patch(id, { status: 'queued', progress: 0, error: undefined })
      enqueue(id, entry.file)
    },
    [enqueue, patch]
  )

  const uploadAll = useCallback(() => {
    for (const entry of filesRef.current) {
      if (entry.status === 'uploading' || entry.status === 'success') continue

      enqueue(entry.id, entry.file)
    }
  }, [enqueue])

  // Aperçus : créés à la première apparition d'une image, révoqués au retrait.
  useEffect(() => {
    if (optionsRef.current.preview === false) return
    if (typeof URL === 'undefined') return
    if (typeof URL.createObjectURL !== 'function') return

    let changed = false
    const next = files.map(entry => {
      if (entry.previewUrl) return entry
      if (!entry.type.startsWith('image/')) return entry

      let url = previewsRef.current.get(entry.id)

      if (!url) {
        try {
          url = URL.createObjectURL(entry.file)
        } catch {
          return entry
        }

        previewsRef.current.set(entry.id, url)
      }

      changed = true

      return { ...entry, previewUrl: url }
    })

    if (changed) commit(() => next)
  }, [files, commit])

  useEffect(() => {
    if (typeof URL === 'undefined') return
    if (typeof URL.revokeObjectURL !== 'function') return

    const alive = new Set(files.map(entry => entry.id))

    for (const [id, url] of previewsRef.current) {
      if (alive.has(id)) continue

      URL.revokeObjectURL(url)
      previewsRef.current.delete(id)
    }
  }, [files])

  // `defaultFiles` resynchronisé quand son contenu change : les entrées
  // toujours présentes gardent leur `id` (donc leur progression), les
  // nouvelles sont ajoutées, les disparues sont retirées.
  const defaults = options.defaultFiles ?? []
  const defaultsRef = useRef(defaults)
  defaultsRef.current = defaults
  const defaultsKey = defaults.map(signature).join('|')

  useEffect(() => {
    const next: UploadFile<Result>[] = []
    const known = new Map(
      filesRef.current.map(entry => [signature(entry.file), entry])
    )

    for (const file of defaultsRef.current) {
      const key = signature(file)
      const existing = known.get(key)

      if (existing) {
        known.delete(key)
        next.push(existing)
      } else {
        next.push(createEntry<Result>(file))
      }
    }

    const current = filesRef.current
    const same =
      next.length === current.length &&
      next.every((entry, index) => entry.id === current[index].id)

    if (!same) commit(() => next)
  }, [defaultsKey, commit])

  const firstRenderRef = useRef(true)

  useEffect(() => {
    if (firstRenderRef.current) {
      firstRenderRef.current = false
      return
    }

    optionsRef.current.onFilesChange?.(files)
  }, [files])

  useEffect(() => {
    // Les deux Maps ne sont jamais remplacées : les capturer explicitement
    // satisfait `exhaustive-deps` et documente qu'on nettoie bien l'instance
    // créée par ce montage.
    const controllers = controllersRef.current
    const previews = previewsRef.current

    mountedRef.current = true

    return () => {
      mountedRef.current = false

      for (const controller of controllers.values()) {
        controller.abort()
      }

      controllers.clear()
      queueRef.current = []
      activeRef.current = 0

      if (
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        for (const url of previews.values()) {
          URL.revokeObjectURL(url)
        }
      }

      previews.clear()
    }
  }, [])

  const progress = useMemo(() => {
    if (files.length === 0) return 0

    return (
      files.reduce((total, entry) => total + entry.progress, 0) / files.length
    )
  }, [files])

  return {
    files,
    addFiles,
    removeFile,
    removeFiles,
    clear,
    retry,
    cancel,
    uploadAll,
    progress,
    isUploading: files.some(entry => entry.status === 'uploading'),
    hasPending: files.some(entry => entry.status === 'queued')
  }
}
