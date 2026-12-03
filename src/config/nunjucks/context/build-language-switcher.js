/**
 * The English and Welsh links for the language toggle: the current page with `lang` set, keeping
 * its other query parameters. Based on waste-obligations-frontend's, so both services build the
 * toggle the same way.
 *
 * The links are only a query string, such as `?period=2026-H1&lang=cy`, which the browser applies
 * to the page it's on. Unlike obligations, they don't include the request path: on a 404 for
 * `//evil.com` that path would make the link `//evil.com?lang=cy`, which goes to another site.
 * Leaving the path out also keeps any reverse proxy prefix, without adding it here.
 *
 * @param {import('@hapi/hapi').Request} [request]
 * @returns {{ en: string, cy: string }}
 */
export function buildLanguageSwitcherUrls(request) {
  const search = new URLSearchParams(request?.url?.search ?? '')

  search.set('lang', 'en')
  const en = `?${search}`
  search.set('lang', 'cy')
  const cy = `?${search}`

  return { en, cy }
}
