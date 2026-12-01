// Ported from DEFRA/waste-obligations-frontend (src/server/common/helpers/i18n), so the two
// services choose a language the same way.

export const SUPPORTED_LOCALES = Object.freeze(['en', 'cy'])
export const DEFAULT_LOCALE = 'en'

export function normaliseLocale(rawLocale) {
  return String(rawLocale ?? '')
    .trim()
    .toLowerCase()
    .split('-')[0]
}

/**
 * @param {string} locale
 * @returns {locale is 'en' | 'cy'}
 */
export function isSupportedLocale(locale) {
  return SUPPORTED_LOCALES.includes(normaliseLocale(locale))
}
