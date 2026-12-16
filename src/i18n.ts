import { useContext, useMemo } from 'react'

import {
  createTranslator,
  getUploaderMessages,
  TranslatorContext
} from '@rouftomb/core'
import type { MessageOverrides, Translator } from '@rouftomb/core'

/**
 * Traducteur de l'uploader, hors React.
 *
 * Les clés de l'uploader sont fusionnées avec celles du calendrier fournies par
 * `createTranslator` : `dropZone` vient de l'uploader, `cancel` du calendrier.
 * Les `overrides` de l'appelant gagnent sur les deux.
 *
 * ```ts
 * const t = createUploaderTranslator('fr')
 * t('dropZone') // « Glissez-déposez vos fichiers ici »
 * ```
 */
export function createUploaderTranslator(
  locale?: string,
  overrides: MessageOverrides = {}
): Translator {
  return createTranslator(locale, {
    ...(getUploaderMessages(locale) as unknown as MessageOverrides),
    ...overrides
  })
}

/**
 * Traducteur de l'uploader dans un composant.
 *
 * Trois niveaux, dans cet ordre : le traducteur fourni par l'application
 * (`TranslatorContext`), le dictionnaire de l'uploader, puis la clé brute. Le
 * premier niveau gagne pour que les surcharges de l'intégrateur ne soient
 * jamais écrasées ; le deuxième évite de dupliquer vingt clés dans chaque
 * application.
 */
export function useUploaderTranslator(
  locale?: string,
  overrides?: MessageOverrides
): Translator {
  const provided = useContext(TranslatorContext)

  return useMemo(() => {
    const fallback = createUploaderTranslator(locale, overrides)

    if (!provided) return fallback

    return (key, values) => {
      const value = provided(key, values)

      // `createTranslator` renvoie la clé quand elle est inconnue : c'est le
      // signal pour descendre d'un niveau.
      return value === key ? fallback(key, values) : value
    }
  }, [provided, locale, overrides])
}
