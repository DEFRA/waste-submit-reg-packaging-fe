import { SIGN_IN_PATH } from '#/server/auth/constants.js'
import { isPublicPath } from '#/server/auth/public-paths.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'

/**
 * Sends signed-out users to sign in. The page they asked for is remembered so they return to
 * it afterwards.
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
        }

        return h.redirect(SIGN_IN_PATH).takeover()
      })
    }
  }
}
