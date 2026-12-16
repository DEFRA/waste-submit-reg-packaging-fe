import { SIGN_IN_PATH } from '#/server/auth/constants.js'
import { isPublicPath } from '#/server/auth/public-paths.js'
import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import {
  clearAuthLocale,
  persistAuthLocale
} from '#/server/common/helpers/i18n/locale-url.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'

/**
 * Sends signed-out users to sign in. The page they asked for, and the language they were in, are
 * remembered so they return to it afterwards.
 */
export const requireAuth = {
  plugin: {
    name: 'require-auth',
    register(server) {
      server.ext('onPreAuth', (request, h) => {
        if (isPublicPath(request.path) || request.yar.get('credentials')) {
          return h.continue
        }

        const returnUrl = `${request.path}${request.url.search}`
        if (request.method === 'get' && isSafeRedirect(returnUrl)) {
          request.yar.set('authReturnUrl', returnUrl)
          // Its language too, as B2C returns to /signin-oidc with no ?lang of its own. Kept with the
          // page, so another tab sent to sign in meanwhile can't give it a different language.
          persistAuthLocale(request, getLocale(request))
        } else {
          // No page to return to: forget both, so none from an earlier sign-in is used.
          request.yar.clear('authReturnUrl')
          clearAuthLocale(request)
        }

        return h.redirect(SIGN_IN_PATH).takeover()
      })
    }
  }
}
