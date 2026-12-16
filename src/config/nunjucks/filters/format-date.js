import { format, isDate, parseISO } from 'date-fns'
import { cy } from 'date-fns/locale'

import { DEFAULT_LOCALE } from '#/server/common/helpers/i18n/locales.js'

/**
 * @param {Date | string} value
 * @param {string} [formattedDateStr] - a date-fns format
 * @param {string} [locale] - the page's language: `cy` gives Welsh month and day names
 */
export function formatDate(
  value,
  formattedDateStr = 'EEE do MMMM yyyy',
  locale = DEFAULT_LOCALE
) {
  const date = isDate(value) ? value : parseISO(value)

  return format(date, formattedDateStr, locale === 'cy' ? { locale: cy } : {})
}
