// Ported from DEFRA/waste-packaging-regulators-fe and DEFRA/waste-obligations-frontend
// (src/server/common/helpers/i18n), so the CDP services choose a language the same way.

import { SIGN_IN_PATH } from '#/server/auth/constants.js'
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  normaliseLocale
} from './locales.js'

/**
 * The session key holding the language across the B2C sign-in round trip only. Set each time the
 * user is sent to sign in, read only when B2C sends them back (SIGN_IN_PATH), and gone once they
 * are signed in (the session is reset). The language is otherwise carried in the address
 * (`?lang=cy`), not in the session: a sign-in left unfinished doesn't change other pages.
 */
export const AUTH_LOCALE_SESSION_KEY = 'authLocale'

function getAuthLocale(request) {
  if (request?.path !== SIGN_IN_PATH) {
    return null
  }

  try {
    const locale = normaliseLocale(request?.yar?.get(AUTH_LOCALE_SESSION_KEY))

    return isSupportedLocale(locale) ? locale : null
  } catch {
    // yar throws until it has loaded the session: an error page can render before then.
    return null
  }
}

/**
 * The browser's preferred supported language: of the `Accept-Language` tags this service supports,
 * the one with the highest weight (`q`, 1 when not given), the earlier one on a tie. A tag with
 * q=0, or a q that can't be read, is left out. `cy-GB` counts as `cy`.
 */
function getBrowserLocale(request) {
  const preferences = String(request?.headers?.['accept-language'] ?? '')
    .split(',')
    .map((entry) => {
      const [tag, ...params] = entry.split(';')
      const q = params
        .map((param) => param.trim())
        .find((param) => /^q\s*=/i.test(param))

      return {
        locale: normaliseLocale(tag),
        // No q is 1. A q that isn't a plain number (q=bad, q = 0) is 0, so not chosen.
        weight: q === undefined ? 1 : Number(/^q=([\d.]+)$/i.exec(q)?.[1] ?? 0)
      }
    })
    .filter(({ locale, weight }) => isSupportedLocale(locale) && weight > 0)

  // A stable sort, so tags of equal weight keep the browser's order.
  return preferences.toSorted((a, b) => b.weight - a.weight)[0]?.locale ?? null
}

/**
 * The `lang` query parameter, if it names a supported language. Given more than once
 * (`?lang=fr&lang=cy`), the last supported one wins.
 */
function getQueryLocale(request) {
  return [request?.query?.lang]
    .flat()
    .map(normaliseLocale)
    .findLast(isSupportedLocale)
}

/**
 * The language a page gets when its address has no `lang`: the browser's, then English. What a
 * link or redirect is compared with (locale-url.js), as the page it leads to is never the sign-in
 * return.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {'en' | 'cy'}
 */
export function getLocaleWithoutLang(request) {
  return getBrowserLocale(request) ?? DEFAULT_LOCALE
}

/**
 * The language to show the page in: a `lang` query parameter (`?lang=cy`), which links carry;
 * on the sign-in return, the language kept for sign-in; otherwise the browser's, then English.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {'en' | 'cy'}
 */
export function getLocale(request) {
  return (
    getQueryLocale(request) ??
    getAuthLocale(request) ??
    getLocaleWithoutLang(request)
  )
}
