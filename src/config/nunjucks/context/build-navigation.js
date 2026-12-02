import { config } from '#/config/config.js'
import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '#/server/plugins/require-auth.js'
import { REPORT_PACKAGING_DATA_PATH } from '#/server/routes/report-packaging-data/paths.js'

function isSignedIn(request) {
  try {
    return Boolean(request?.yar?.get('credentials'))
  } catch {
    // Error pages can render before the session is loaded, when yar.get throws.
    return false
  }
}

/**
 * The service navigation links, in the page's language. Signed out, there is only Sign in.
 * Signed in: Home, Manage account and Sign out. The same as waste-obligations-frontend.
 *
 * @param {import('@hapi/hapi').Request} request
 */
export function buildNavigation(request) {
  const locale = getLocale(request)

  if (!isSignedIn(request)) {
    return [
      {
        text: translate(locale, 'common.nav.signIn'),
        href: withForwardedPrefix(request, SIGN_IN_PATH)
      }
    ]
  }

  return [
    {
      text: translate(locale, 'common.nav.home'),
      href: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH),
      current: request?.path === REPORT_PACKAGING_DATA_PATH
    },
    {
      text: translate(locale, 'common.nav.manageAccount'),
      href: config.get('manageAccountUrl')
    },
    {
      text: translate(locale, 'common.nav.signOut'),
      href: withForwardedPrefix(request, SIGN_OUT_PATH)
    }
  ]
}
