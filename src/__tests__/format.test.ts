import { describe, expect, test } from 'bun:test'

import { formatBytes } from '../format'
import { describeAccept, describeIssue } from '../messages'
import { createUploaderTranslator } from '../i18n'

describe('formatBytes', () => {
  test('unités en base 1024', () => {
    expect(formatBytes(0, 'en')).toBe('0 B')
    expect(formatBytes(512, 'en')).toBe('512 B')
    expect(formatBytes(1024, 'en')).toBe('1 kB')
    expect(formatBytes(1536, 'en')).toBe('1.5 kB')
    expect(formatBytes(10 * 1024, 'en')).toBe('10 kB')
    expect(formatBytes(5 * 1024 * 1024, 'en')).toBe('5 MB')
  })

  test('suit la locale pour le séparateur décimal', () => {
    expect(formatBytes(1536, 'fr-FR')).toBe('1,5 kB')
    expect(formatBytes(1536, 'de-DE')).toBe('1,5 kB')
  })

  test('valeur invalide : chaîne vide plutôt que NaN', () => {
    expect(formatBytes(Number.NaN)).toBe('')
    expect(formatBytes(-1)).toBe('')
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('')
  })
})

describe('describeAccept', () => {
  test('fusionne accept et allowedExtensions', () => {
    expect(describeAccept('image/*,.pdf', ['png', '.PDF'])).toBe(
      'image/*, PDF, PNG'
    )
  })

  test('chaîne vide sans contrainte', () => {
    expect(describeAccept()).toBe('')
    expect(describeAccept('', [])).toBe('')
  })
})

describe('describeIssue', () => {
  const t = createUploaderTranslator('fr')

  test('formate la limite en octets', () => {
    const message = describeIssue(
      {
        code: 'file-too-large',
        params: { name: 'scan.pdf', limit: 5 * 1024 * 1024 }
      },
      t,
      'fr'
    )

    expect(message).toBe('« scan.pdf » dépasse la limite de 5 MB.')
  })

  test('traduit chaque code', () => {
    const messages = (
      [
        { code: 'type-not-allowed', params: { name: 'a.exe' } },
        { code: 'extension-not-allowed', params: { name: 'a.exe' } },
        { code: 'too-many-files', params: { name: 'a.png', limit: 3 } },
        { code: 'duplicate', params: { name: 'a.png' } },
        {
          code: 'image-too-small',
          params: {
            name: 'a.png',
            width: 10,
            height: 10,
            minWidth: 20,
            minHeight: 20
          }
        },
        {
          code: 'image-too-large',
          params: {
            name: 'a.png',
            width: 30,
            height: 30,
            maxWidth: 20,
            maxHeight: 20
          }
        }
      ] as const
    ).map(issue => describeIssue(issue, t, 'fr'))

    expect(messages).toEqual([
      '« a.exe » : type de fichier non accepté.',
      '« a.exe » : extension non acceptée.',
      '« a.png » : 3 fichiers au maximum.',
      '« a.png » est déjà dans la liste.',
      '« a.png » : 10×10 px, minimum 20×20 px.',
      '« a.png » : 30×30 px, maximum 20×20 px.'
    ])
  })
})
