const UNITS = ['B', 'kB', 'MB', 'GB', 'TB'] as const

/**
 * Taille lisible (`1,5 kB` en français, `1.5 kB` en anglais).
 *
 * Base 1024, unités courtes invariantes (`B`, `kB`, `MB`…) : c'est ce
 * qu'affichent les navigateurs et les systèmes, et ça évite l'ambiguïté
 * `ko`/`kB` d'une traduction. Seuls le séparateur décimal et les groupes
 * suivent la locale. Une valeur invalide renvoie une chaîne vide plutôt que
 * `NaN`.
 */
export function formatBytes(bytes: number, locale?: string): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''

  let value = bytes
  let unit = 0

  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }

  const formatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: unit === 0 || value >= 10 ? 0 : 1
  })

  return `${formatter.format(value)} ${UNITS[unit]}`
}
