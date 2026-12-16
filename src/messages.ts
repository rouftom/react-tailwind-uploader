import type { Translator } from '@rouftomb/core'

import { formatBytes } from './format'
import type { ValidationIssue } from './validation'
import { normalizeExtensions, parseAccept } from './validation'

/**
 * Libellé traduit d'un refus.
 *
 * Les tailles sont formatées ici (`{limit}` reçoit `5 Mo`, pas `5242880`) :
 * c'est la seule couche qui connaît la locale et le formateur. Les dimensions
 * passent telles quelles, ce sont des nombres de pixels.
 */
export function describeIssue(
  issue: ValidationIssue,
  t: Translator,
  locale?: string
): string {
  const params: Record<string, string | number> = { ...issue.params }

  if (issue.code === 'file-too-large' && typeof params.limit === 'number') {
    params.limit = formatBytes(params.limit, locale)
  }

  switch (issue.code) {
    case 'file-too-large':
      return t('fileTooLarge', params)
    case 'type-not-allowed':
      return t('typeNotAllowed', params)
    case 'extension-not-allowed':
      return t('extensionNotAllowed', params)
    case 'too-many-files':
      return t('tooManyFiles', params)
    case 'duplicate':
      return t('duplicate', params)
    case 'image-too-small':
      return t('imageTooSmall', params)
    case 'image-too-large':
      return t('imageTooLarge', params)
  }
}

/**
 * Description lisible des formats acceptés.
 *
 * `accept="image/*,.pdf"` + `allowedExtensions={['png']}` donne
 * `image/*, PDF, PNG` : les extensions sont mises en majuscules (convention
 * des interfaces), les types MIME restent tels quels.
 */
export function describeAccept(
  accept?: string,
  allowedExtensions?: readonly string[]
): string {
  const { types, extensions } = parseAccept(accept ?? '')
  const all = [
    ...types,
    ...extensions,
    ...normalizeExtensions(allowedExtensions)
  ]
  const unique = [...new Set(all.filter(Boolean))]

  return unique
    .map(value => (value.includes('/') ? value : value.toUpperCase()))
    .join(', ')
}

/** Libellé de statut d'une entrée (`queued`, `uploading`, `success`…). */
export function describeStatus(
  status: 'queued' | 'uploading' | 'success' | 'error' | 'canceled',
  t: Translator
): string {
  switch (status) {
    case 'queued':
      return t('queued')
    case 'uploading':
      return t('uploading')
    case 'success':
      return t('uploaded')
    case 'error':
      return t('failed')
    case 'canceled':
      return t('canceled')
  }
}
