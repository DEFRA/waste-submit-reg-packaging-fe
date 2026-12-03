import { config } from '#/config/config.js'
import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '#/server/plugins/require-auth.js'
import { REPORT_PACKAGING_DATA_PATH } from '#/server/routes/report-packaging-data/paths.js'

const SIGNED_IN = 'signed-in'
const SIGNED_OUT = 'signed-out'
const UNKNOWN = 'unknown'

function signInState(request) {
  try {
    return request.yar.get('credentials') ? SIGNED_IN : SIGNED_OUT
  } catch {
    // The session isn't loaded on some error pages, such as a 404 for an unknown URL, so we
    // can't tell whether the user is signed in.
    return UNKNOWN
  }
}

/**
 * The service navigation links, in the page's language:
 * - signed in: Home, Manage account and Sign out, as in waste-obligations-frontend
 * - signed out: only Sign in
 * - when the session can't be read: Home and Manage account, as on every page before. Not Sign
 *   in, because signing in again starts a new session, which loses the journey's answers. And not
 *   Sign out, which a signed-out user doesn't need.
 *
 * @param {import('@hapi/hapi').Request} request
 */
export function buildNavigation(request) {
  const locale = getLocale(request)
  const state = signInState(request)

  if (state === SIGNED_OUT) {
    return [
      {
        text: translate(locale, 'common.nav.signIn'),
        href: withForwardedPrefix(request, SIGN_IN_PATH)
      }
    ]
  }

  const links = [
    {
      text: translate(locale, 'common.nav.home'),
      href: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH),
      current: request?.path === REPORT_PACKAGING_DATA_PATH
    },
    {
      text: translate(locale, 'common.nav.manageAccount'),
      href: config.get('manageAccountUrl')
    }
  ]

  if (state === SIGNED_IN) {
    links.push({
      text: translate(locale, 'common.nav.signOut'),
      href: withForwardedPrefix(request, SIGN_OUT_PATH)
    })
  }

  return links
}
