// Cookies plugin — injects consent state into every template response.
//
// This plugin does two critical things on every view response:
//
// 1. Adds `cookiesPolicy` to the template context so templates can
//    conditionally show/hide the banner and GTM scripts.
//
// 2. Adds `currentPath` so the cookie banner form knows where to
//    redirect back to after the user makes a choice.
//
// 3. If the user has NOT accepted analytics, calls removeAnalytics()
//    to server-side delete any GA cookies. This catches the case where
//    a user previously accepted, GA set cookies, and they later rejected
//    via the cookie preferences page WITHOUT JavaScript enabled.
//
// WHY onPreResponse?
// This extension point runs after the route handler has built the response
// but before it's sent to the client. By this point response.source.context
// exists (for view responses), so we can safely inject template variables.

import { config } from '#/config/config.js'
import {
  getCurrentPolicy,
  removeAnalytics
} from '#/server/common/helpers/cookie-policy-manager.js'
import {
  isSupportedLocale,
  normaliseLocale
} from '#/server/common/helpers/i18n/locales.js'

const cookieNamePolicy = config.get('cookieConsent.name')
const cookiePolicy = config.get('cookieConsent.policy')

/**
 * The page's own address, for the cookie banner to send the user back to. A `lang` this service
 * doesn't support is left out, and a supported one is given as `en` or `cy`: the page ignores any
 * other value (get-locale.js), so copying it into the page would only echo back whatever the
 * address was sent with. Supported values keep their order, so the last one still wins. Any other
 * address is returned as it came.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {string}
 */
export function currentPathFor(request) {
  const search = request.url.search ?? ''
  const query = new URLSearchParams(search)
  const langs = query.getAll('lang')
  const supported = langs.filter(isSupportedLocale).map(normaliseLocale)

  if (
    langs.length === supported.length &&
    langs.every((lang, index) => lang === supported[index])
  ) {
    return `${request.path}${search}`
  }

  query.delete('lang')
  for (const lang of supported) {
    query.append('lang', lang)
  }
  const rebuilt = query.toString()

  return rebuilt ? `${request.path}?${rebuilt}` : request.path
}

export const cookieConsent = {
  plugin: {
    name: 'cookie-consent',
    register: (server, _) => {
      // Register the consent cookie with Hapi so it knows how to
      // encode/decode it automatically.
      server.state(cookieNamePolicy, cookiePolicy)

      server.ext('onPreResponse', (request, h) => {
        // Every rendered page, error pages included: catchAll renders those
        // before this runs (src/server/server.js).
        if (
          request.response.variety === 'view' &&
          request.response.source.context
        ) {
          // Prevent the browser from caching view responses or storing them
          // in the back/forward cache (bfcache). Pages contain personalised
          // content (consent state, CSRF tokens, CSP nonces) that must be
          // fresh on every visit. Without this, the browser can restore a
          // stale page via the Back button that still contains the GTM script,
          // re-enabling tracking after the user has withdrawn consent.
          request.response.header('cache-control', 'no-store')

          const cookiesPolicy = getCurrentPolicy(request, h)

          // Make consent state available in all templates
          request.response.source.context.cookiesPolicy = cookiesPolicy

          // Pass the current URL so the banner form can redirect back
          request.response.source.context.currentPath = currentPathFor(request)

          // Server-side removal of GA cookies when analytics is rejected.
          // This is essential for users without JavaScript.
          // Only remove when the user has explicitly confirmed their preference —
          // on first visit (confirmed: false) the user has not yet made a choice,
          // so we must not delete GA cookies that may have been set by sibling
          // services on a shared domain where the user DID consent.
          if (cookiesPolicy.confirmed && !cookiesPolicy.analytics) {
            removeAnalytics(request, h)
          }
        }

        return h.continue
      })
    }
  }
}
