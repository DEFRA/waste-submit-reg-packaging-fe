// Ported from DEFRA/waste-packaging-regulators-fe (src/server/common/helpers/i18n/locale-url.js).

import {
  AUTH_LOCALE_SESSION_KEY,
  getLocaleWithoutLang,
  getLocale
} from './get-locale.js'
import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  normaliseLocale
} from './locales.js'

function hasLangQuery(pathOrUrl) {
  const queryIndex = pathOrUrl.indexOf('?')

  if (queryIndex === -1) {
    return false
  }

  const query = pathOrUrl.slice(queryIndex + 1).split('#')[0]

  return new URLSearchParams(query).getAll('lang').some(isSupportedLocale)
}

/**
 * A link in a language: adds `lang`, unless the link already names a language. English adds
 * nothing when the page that follows would be English anyway (`impliedLocale`, what a request with
 * no `lang` gets), so most English addresses stay as they are.
 *
 * @param {string} pathOrUrl
 * @param {string} locale - the language the link is for
 * @param {string} [impliedLocale] - the language the next request gets without `lang`
 * @returns {string}
 */
export function localeUrl(pathOrUrl, locale, impliedLocale = DEFAULT_LOCALE) {
  const normalised = normaliseLocale(locale)

  if (
    typeof pathOrUrl !== 'string' ||
    !isSupportedLocale(normalised) ||
    (normalised === DEFAULT_LOCALE &&
      normaliseLocale(impliedLocale) === DEFAULT_LOCALE) ||
    hasLangQuery(pathOrUrl)
  ) {
    return pathOrUrl
  }

  const hashIndex = pathOrUrl.indexOf('#')
  const url = hashIndex === -1 ? pathOrUrl : pathOrUrl.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : pathOrUrl.slice(hashIndex)
  const separator = url.includes('?') ? '&' : '?'

  return `${url}${separator}lang=${normalised}${hash}`
}

/**
 * A link to `pathOrUrl` in the request's language.
 *
 * @param {import('@hapi/hapi').Request} request
 * @param {string} pathOrUrl
 */
export function localeUrlFor(request, pathOrUrl) {
  return localeUrl(pathOrUrl, getLocale(request), getLocaleWithoutLang(request))
}

/**
 * Redirects to one of this service's paths in the request's language.
 *
 * Give the service's own path: plugins/forwarded-prefix-redirects.js adds the forwarded prefix to
 * every redirect, so it is not added here (regulators add it here, as they have no such plugin).
 *
 * @param {import('@hapi/hapi').ResponseToolkit} h
 * @param {import('@hapi/hapi').Request} request
 * @param {string} path
 */
export function redirectWithLocale(h, request, path) {
  return h.redirect(localeUrlFor(request, path))
}

/**
 * Keeps the language for the B2C sign-in round trip, which returns to /signin-oidc with no `lang`
 * of its own. English is kept too, so it replaces a language left by an earlier sign-in, and isn't
 * lost to a browser in Welsh. Signing in resets the session, which clears it.
 *
 * @param {import('@hapi/hapi').Request} request
 * @param {'en' | 'cy'} locale
 */
export function persistAuthLocale(request, locale) {
  request.yar?.set(AUTH_LOCALE_SESSION_KEY, locale)
}

/**
 * Forgets the language kept for sign-in, when this trip to sign in has no page to return to, so
 * one kept by an earlier, unfinished sign-in isn't used.
 *
 * @param {import('@hapi/hapi').Request} request
 */
export function clearAuthLocale(request) {
  request.yar?.clear(AUTH_LOCALE_SESSION_KEY)
}
