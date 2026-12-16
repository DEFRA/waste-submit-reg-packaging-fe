import { AZURE_AD_B2C_AUTH_STRATEGY } from '#/server/auth/azure-ad-b2c.js'
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '#/server/auth/constants.js'
import {
  signInOidcController,
  signOutController
} from '#/server/routes/auth/controller.js'
import { handleB2cCallbackError } from '#/server/routes/auth/sign-in-oidc.js'

/**
 * The sign-in route, and the sign-out route. Requesting /signin-oidc starts sign-in with
 * Azure AD B2C, and it is the redirect URI that B2C returns the user to. /sign-out ends the
 * session here and at B2C.
 */
export const auth = {
  plugin: {
    name: 'auth',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: SIGN_IN_PATH,
          options: {
            auth: {
              strategy: AZURE_AD_B2C_AUTH_STRATEGY,
              // 'try' so that a failed sign-in reaches the handler and shows an error page,
              // rather than starting sign-in again (an infinite redirect).
              mode: 'try'
            },
            ext: {
              onPreAuth: { method: handleB2cCallbackError }
            }
          },
          ...signInOidcController
        },
        {
          method: 'GET',
          path: SIGN_OUT_PATH,
          ...signOutController
        }
      ])
    }
  }
}
