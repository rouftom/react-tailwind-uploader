import { afterEach, describe, expect, mock, test } from 'bun:test'

import { act, cleanup, renderHook } from '@testing-library/react'

import type { UploadHelpers } from '../types'
import type { ValidationResult } from '../validation'
import { useFileUpload } from '../useFileUpload'

afterEach(cleanup)

function makeFile(
  name: string,
  options: { size?: number; type?: string; lastModified?: number } = {}
): File {
  const file = new File(['contenu'], name, {
    type: options.type ?? 'text/plain',
    lastModified: options.lastModified ?? 1
  })

  if (options.size !== undefined) {
    Object.defineProperty(file, 'size', { value: options.size })
  }

  return file
}

/** Laisse tourner les microtâches des téléversements lancés dans le même tick. */
const flush = () =>
  act(async () => {
    await Bun.sleep(0)
  })

describe('useFileUpload', () => {
  test('ajoute un fichier et le téléverse avec l’adaptateur par défaut', async () => {
    const { result } = renderHook(() => useFileUpload())

    await act(async () => {
      await result.current.addFiles([makeFile('notes.txt')])
    })
    await flush()

    expect(result.current.files).toHaveLength(1)
    expect(result.current.files[0]).toMatchObject({
      name: 'notes.txt',
      extension: 'txt',
      status: 'success',
      progress: 1
    })
    expect(result.current.isUploading).toBe(false)
  })

  test('refuse les fichiers invalides sans les ajouter', async () => {
    const onReject = mock(() => {})
    const { result } = renderHook(() =>
      useFileUpload({ maxFileSize: 10, onReject })
    )

    let outcome: ValidationResult<File> | undefined

    await act(async () => {
      outcome = await result.current.addFiles([
        makeFile('gros.bin', { size: 11 })
      ])
    })

    expect(result.current.files).toEqual([])
    expect(outcome?.rejected).toHaveLength(1)
    expect(outcome?.rejected[0].issues[0].code).toBe('file-too-large')
    expect(onReject).toHaveBeenCalledTimes(1)
  })

  test('refuse un doublon du lot précédent', async () => {
    const { result } = renderHook(() => useFileUpload())
    const file = makeFile('notes.txt', { lastModified: 42 })

    await act(async () => {
      await result.current.addFiles([file])
    })

    let outcome: ValidationResult<File> | undefined

    await act(async () => {
      outcome = await result.current.addFiles([file])
    })

    expect(result.current.files).toHaveLength(1)
    expect(outcome?.rejected[0].issues[0].code).toBe('duplicate')
  })

  test('applique le plafond maxFiles', async () => {
    const { result } = renderHook(() => useFileUpload({ maxFiles: 2 }))

    await act(async () => {
      await result.current.addFiles([
        makeFile('a.txt'),
        makeFile('b.txt'),
        makeFile('c.txt')
      ])
    })

    expect(result.current.files.map(file => file.name)).toEqual([
      'a.txt',
      'b.txt'
    ])
  })

  test('expose la progression et l’état par fichier', async () => {
    let helpers: UploadHelpers | undefined
    let resolveUpload: (() => void) | undefined

    const { result } = renderHook(() =>
      useFileUpload({
        uploadFile: (_file, received) => {
          helpers = received

          return new Promise<void>(resolve => {
            resolveUpload = resolve
          })
        }
      })
    )

    await act(async () => {
      await result.current.addFiles([makeFile('a.txt')])
    })

    expect(result.current.files[0].status).toBe('uploading')
    expect(result.current.isUploading).toBe(true)

    act(() => helpers?.onProgress(0.25))

    expect(result.current.files[0].progress).toBe(0.25)
    expect(result.current.progress).toBe(0.25)

    // Les valeurs hors bornes sont ramenées.
    act(() => helpers?.onProgress(4))
    expect(result.current.files[0].progress).toBe(1)

    await act(async () => {
      resolveUpload?.()
      await Bun.sleep(0)
    })

    expect(result.current.files[0].status).toBe('success')
    expect(result.current.progress).toBe(1)
  })

  test('annule : le signal est abandonné et le statut passe à canceled', async () => {
    let signal: AbortSignal | undefined

    const { result } = renderHook(() =>
      useFileUpload({
        uploadFile: (_file, helpers) => {
          signal = helpers.signal

          return new Promise((_resolve, reject) => {
            helpers.signal.addEventListener('abort', () => {
              reject(new Error('aborted'))
            })
          })
        }
      })
    )

    await act(async () => {
      await result.current.addFiles([makeFile('a.txt')])
    })

    const id = result.current.files[0].id

    await act(async () => {
      result.current.cancel(id)
      await Bun.sleep(0)
    })

    expect(signal?.aborted).toBe(true)
    expect(result.current.files[0].status).toBe('canceled')
  })

  test('réessaie après un échec', async () => {
    let attempt = 0

    const { result } = renderHook(() =>
      useFileUpload({
        uploadFile: async () => {
          attempt += 1

          if (attempt === 1) throw new Error('réseau indisponible')

          return 'ok'
        }
      })
    )

    await act(async () => {
      await result.current.addFiles([makeFile('a.txt')])
    })
    await flush()

    expect(result.current.files[0].status).toBe('error')
    expect(result.current.files[0].error).toBe('réseau indisponible')

    const id = result.current.files[0].id

    await act(async () => {
      result.current.retry(id)
    })
    await flush()

    expect(result.current.files[0].status).toBe('success')
    expect(result.current.files[0].result).toBe('ok')
    expect(result.current.files[0].error).toBeUndefined()
  })

  test('retire un fichier et vide la liste', async () => {
    const { result } = renderHook(() => useFileUpload())

    await act(async () => {
      await result.current.addFiles([makeFile('a.txt'), makeFile('b.txt')])
    })

    const [first] = result.current.files

    act(() => result.current.removeFile(first.id))
    expect(result.current.files.map(file => file.name)).toEqual(['b.txt'])

    act(() => result.current.clear())
    expect(result.current.files).toEqual([])
  })

  test('crée une URL d’aperçu pour les images seulement', async () => {
    const { result } = renderHook(() => useFileUpload())

    await act(async () => {
      await result.current.addFiles([
        makeFile('photo.png', { type: 'image/png' }),
        makeFile('notes.txt')
      ])
    })
    await flush()

    const [image, text] = result.current.files

    expect(image.previewUrl).toStartWith('blob:')
    expect(text.previewUrl).toBeUndefined()
  })

  test('resynchronise defaultFiles en conservant les identifiants', async () => {
    const first = makeFile('a.txt', { lastModified: 1 })
    const second = makeFile('b.txt', { lastModified: 2 })

    const { result, rerender } = renderHook(
      ({ files }: { files: File[] }) => useFileUpload({ defaultFiles: files }),
      { initialProps: { files: [first] } }
    )

    await flush()

    const firstId = result.current.files[0].id

    rerender({ files: [first, second] })

    expect(result.current.files.map(file => file.name)).toEqual([
      'a.txt',
      'b.txt'
    ])
    expect(result.current.files[0].id).toBe(firstId)

    rerender({ files: [second] })

    expect(result.current.files.map(file => file.name)).toEqual(['b.txt'])
  })

  test('signale les changements sans déclencher au montage', async () => {
    const onFilesChange = mock(() => {})
    const { result } = renderHook(() => useFileUpload({ onFilesChange }))

    expect(onFilesChange).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.addFiles([makeFile('a.txt')])
    })

    expect(onFilesChange).toHaveBeenCalled()
  })

  test('sans autoUpload, le fichier reste en attente', async () => {
    const { result } = renderHook(() => useFileUpload({ autoUpload: false }))

    await act(async () => {
      await result.current.addFiles([makeFile('a.txt')])
    })

    expect(result.current.files[0].status).toBe('queued')
    expect(result.current.hasPending).toBe(true)

    await act(async () => {
      result.current.uploadAll()
    })
    await flush()

    expect(result.current.files[0].status).toBe('success')
    expect(result.current.hasPending).toBe(false)
  })
})
