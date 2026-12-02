import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  normaliseLocale
} from './locales.js'

export const USER_LOCALE_SESSION_KEY = 'locale'

function persistUserLocale(request, locale) {
  try {
    request?.yar?.set?.(USER_LOCALE_SESSION_KEY, locale)
  } catch {
    // The session can be unavailable while an error page renders.
  }
}

function getStoredLocale(request) {
  try {
    const locale = normaliseLocale(request?.yar?.get(USER_LOCALE_SESSION_KEY))

    return isSupportedLocale(locale) ? locale : null
  } catch {
    // The session can be unavailable while an error page renders.
    return null
  }
}

/**
 * The language to show the page in. A `lang` query parameter (`?lang=cy`, from the language
 * navigation) wins, and is remembered in the session for later pages. Otherwise the remembered
 * language, otherwise English.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {'en' | 'cy'}
 */
export function getLocale(request) {
  const queryLocale = normaliseLocale(request?.query?.lang)

  if (isSupportedLocale(queryLocale)) {
    persistUserLocale(request, queryLocale)
    return queryLocale
  }

  return getStoredLocale(request) ?? DEFAULT_LOCALE
}
