import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  normaliseLocale
} from './locales.js'

export const USER_LOCALE_SESSION_KEY = 'locale'

/**
 * The language asked for with a `lang` query parameter (`?lang=cy`, from the language toggle),
 * or null if there isn't a supported one.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {'en' | 'cy' | null}
 */
export function getQueryLocale(request) {
  const locale = normaliseLocale(request?.query?.lang)

  return isSupportedLocale(locale) ? locale : null
}

function getStoredLocale(request) {
  try {
    const locale = normaliseLocale(request?.yar?.get(USER_LOCALE_SESSION_KEY))

    return isSupportedLocale(locale) ? locale : null
  } catch {
    // The session isn't loaded on some error pages, such as a 404 for an unknown URL.
    return null
  }
}

/**
 * Remembers a language asked for with `?lang` in the session, for later pages.
 *
 * Call it before the handler runs (the locale plugin does): the session is saved before the page
 * renders, so a language remembered while rendering is lost.
 *
 * @param {import('@hapi/hapi').Request} request
 */
export function rememberQueryLocale(request) {
  const locale = getQueryLocale(request)

  if (!locale) {
    return
  }

  try {
    request.yar.set(USER_LOCALE_SESSION_KEY, locale)
  } catch {
    // The session isn't loaded on routes that skip it (yar's plugins.yar.skip). The page still
    // uses the language, but it isn't remembered.
  }
}

/**
 * The language to show the page in. A `lang` query parameter wins, then the language remembered
 * in the session, then English.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {'en' | 'cy'}
 */
export function getLocale(request) {
  return getQueryLocale(request) ?? getStoredLocale(request) ?? DEFAULT_LOCALE
}
