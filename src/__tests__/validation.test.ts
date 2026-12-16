import { describe, expect, test } from 'bun:test'

import {
  getExtension,
  matchesAccept,
  normalizeExtension,
  normalizeExtensions,
  parseAccept,
  validateDimensions,
  validateFile,
  validateFiles
} from '../validation'
import type { FileLike } from '../validation'

function file(
  name: string,
  options: { size?: number; type?: string; lastModified?: number } = {}
): FileLike {
  return {
    name,
    size: options.size ?? 1024,
    type: options.type ?? '',
    lastModified: options.lastModified ?? 1
  }
}

const codes = (issues: { code: string }[]) => issues.map(issue => issue.code)

describe('getExtension', () => {
  test('minuscule et sans point', () => {
    expect(getExtension('photo.JPG')).toBe('jpg')
    expect(getExtension('Archive.Tar.GZ')).toBe('gz')
  })

  test('un point initial ne fait pas une extension', () => {
    expect(getExtension('.gitignore')).toBe('')
    expect(getExtension('notes.')).toBe('')
    expect(getExtension('sans-extension')).toBe('')
  })

  test('accepte un chemin complet', () => {
    expect(getExtension('dossier/sous-dossier/photo.PNG')).toBe('png')
    expect(getExtension('dossier\\photo.PNG')).toBe('png')
  })
})

describe('normalizeExtension', () => {
  test('tolère point, joker, casse et espaces', () => {
    for (const value of ['.PNG', 'png', '*.png', '*.PNG', ' .png ']) {
      expect(normalizeExtension(value)).toBe('png')
    }
  })

  test('dédoublonne et retire les entrées vides', () => {
    expect(normalizeExtensions(['.PNG', 'png', '', '  ', 'pdf'])).toEqual([
      'png',
      'pdf'
    ])
  })
})

describe('parseAccept', () => {
  test('sépare types MIME et extensions', () => {
    expect(parseAccept('image/*, .PDF, video/mp4')).toEqual({
      types: ['image/*', 'video/mp4'],
      extensions: ['pdf']
    })
  })

  test('accepte vide', () => {
    expect(parseAccept()).toEqual({ types: [], extensions: [] })
    expect(parseAccept('')).toEqual({ types: [], extensions: [] })
  })
})

describe('matchesAccept', () => {
  test('sans accept, tout passe', () => {
    expect(matchesAccept(file('photo.png'))).toBe(true)
  })

  test('joker MIME', () => {
    expect(
      matchesAccept(file('photo.png', { type: 'image/png' }), 'image/*')
    ).toBe(true)
    expect(
      matchesAccept(file('note.txt', { type: 'text/plain' }), 'image/*')
    ).toBe(false)
  })

  test('extension déclarée dans accept, même sans type MIME', () => {
    expect(matchesAccept(file('contrat.PDF'), '.pdf')).toBe(true)
    expect(matchesAccept(file('contrat.docx'), '.pdf')).toBe(false)
  })

  test('extension retenue quand le type MIME ment', () => {
    // Cas réel : un `.epub` annoncé `application/octet-stream`.
    expect(
      matchesAccept(
        file('livre.epub', { type: 'application/octet-stream' }),
        '.epub'
      )
    ).toBe(true)
  })
})

describe('validateFile', () => {
  test('accepte un fichier conforme', () => {
    expect(
      validateFile(file('photo.png', { type: 'image/png', size: 2048 }), {
        accept: 'image/*',
        allowedExtensions: ['png'],
        maxFileSize: 4096
      })
    ).toEqual([])
  })

  test('cumule les motifs de refus', () => {
    const issues = validateFile(
      file('archive.zip', { size: 5000, type: 'application/zip' }),
      { accept: 'image/*', allowedExtensions: ['png'], maxFileSize: 1000 }
    )

    expect(codes(issues)).toEqual([
      'type-not-allowed',
      'extension-not-allowed',
      'file-too-large'
    ])
    expect(issues[2].params).toEqual({ name: 'archive.zip', limit: 1000 })
  })

  test('taille égale à la limite acceptée', () => {
    expect(
      validateFile(file('photo.png', { size: 1000 }), { maxFileSize: 1000 })
    ).toEqual([])
  })
})

describe('validateFiles', () => {
  test('conserve l’ordre et signale les doublons du lot', () => {
    const first = file('a.png', { lastModified: 10 })
    const duplicate = file('a.png', { lastModified: 10 })
    const second = file('b.png', { lastModified: 11 })

    const result = validateFiles([first, duplicate, second])

    expect(result.accepted).toEqual([first, second])
    expect(codes(result.rejected[0].issues)).toEqual(['duplicate'])
  })

  test('détecte les doublons avec les fichiers déjà présents', () => {
    const existing = [file('a.png', { lastModified: 10 })]
    const result = validateFiles([file('a.png', { lastModified: 10 })], {
      existing
    })

    expect(result.accepted).toEqual([])
    expect(codes(result.rejected[0].issues)).toEqual(['duplicate'])
  })

  test('le même nom avec une autre date n’est pas un doublon', () => {
    const result = validateFiles([file('a.png', { lastModified: 99 })], {
      existing: [file('a.png', { lastModified: 10 })]
    })

    expect(result.accepted).toHaveLength(1)
    expect(result.rejected).toEqual([])
  })

  test('maxFiles compte les fichiers déjà présents', () => {
    const result = validateFiles([file('b.png'), file('c.png')], {
      existing: [file('a.png')],
      maxFiles: 2
    })

    expect(result.accepted.map(item => item.name)).toEqual(['b.png'])
    expect(codes(result.rejected[0].issues)).toEqual(['too-many-files'])
  })

  test('maxFiles = 0 refuse tout', () => {
    const result = validateFiles([file('a.png')], { maxFiles: 0 })

    expect(result.accepted).toEqual([])
    expect(codes(result.rejected[0].issues)).toEqual(['too-many-files'])
  })
})

describe('validateDimensions', () => {
  test('accepte dans les bornes', () => {
    expect(
      validateDimensions(
        { width: 800, height: 600 },
        {
          minImageDimensions: { width: 640, height: 480 },
          maxImageDimensions: { width: 1920, height: 1080 }
        }
      )
    ).toEqual([])
  })

  test('image trop petite', () => {
    const issues = validateDimensions(
      { width: 320, height: 200 },
      { minImageDimensions: { width: 640, height: 480 } }
    )

    expect(codes(issues)).toEqual(['image-too-small'])
    expect(issues[0].params).toEqual({
      width: 320,
      height: 200,
      minWidth: 640,
      minHeight: 480
    })
  })

  test('image trop grande', () => {
    const issues = validateDimensions(
      { width: 4000, height: 3000 },
      { maxImageDimensions: { width: 1920, height: 1080 } }
    )

    expect(codes(issues)).toEqual(['image-too-large'])
  })
})
