import bell from '@hapi/bell'

import { config } from '#/config/config.js'
import {
  AZURE_AD_B2C_AUTH_STRATEGY,
  createIssuerLookup,
  getB2cAuthority,
  getPublicUrl,
  isAzureAdB2cConfigured,
  readIdTokenProfile
} from '#/server/auth/azure-ad-b2c.js'

/**
 * Bell refuses to register without a client ID. Rather than stop the service from starting
 * (which would also take down /health), sign-in fails with an error until B2C is configured.
 */
function registerNotConfiguredStrategy(server) {
  server.logger.error(
    'Azure AD B2C is not configured, so nobody can sign in. Set AZURE_AD_B2C_INSTANCE, AZURE_AD_B2C_DOMAIN, AZURE_AD_B2C_USER_FLOW, AZURE_AD_B2C_CLIENT_ID and AZURE_AD_B2C_CLIENT_SECRET.'
  )

  server.auth.scheme('azure-ad-b2c-not-configured', () => ({
    authenticate() {
      throw new Error('Azure AD B2C is not configured')
    }
  }))
  server.auth.strategy(
    AZURE_AD_B2C_AUTH_STRATEGY,
    'azure-ad-b2c-not-configured'
  )
}

/**
 * Registers the Azure AD B2C sign-in strategy (OAuth 2.0 authorisation code flow, via bell).
 * Only the /signin-oidc route uses it; require-auth.js sends signed-out users there.
 */
export const azureAdB2cAuth = {
  plugin: {
    name: 'azure-ad-b2c-auth',
    async register(server) {
      const settings = config.get('auth.azureAdB2c')
      const { clientId, clientSecret, cookie } = settings

      if (!isAzureAdB2cConfigured(settings)) {
        registerNotConfiguredStrategy(server)
        return
      }

      await server.register(bell)

      const authority = getB2cAuthority(settings)
      const getIssuer = createIssuerLookup(
        `${authority}/v2.0/.well-known/openid-configuration`
      )

      server.auth.strategy(AZURE_AD_B2C_AUTH_STRATEGY, 'bell', {
        provider: {
          name: AZURE_AD_B2C_AUTH_STRATEGY,
          protocol: 'oauth2',
          useParamsAuth: true,
          auth: `${authority}/oauth2/v2.0/authorize`,
          token: `${authority}/oauth2/v2.0/token`,
          scope: ['openid', 'profile', 'offline_access'],
          // PKCE ties the authorisation code to this sign-in, so a stolen code can't be redeemed elsewhere.
          pkce: 'S256',
          // Throwing here fails the sign-in, so the route shows its error page.
          async profile(credentials, params) {
            credentials.profile = readIdTokenProfile(params.id_token, {
              clientId,
              issuer: await getIssuer()
            })
          }
        },
        clientId,
        clientSecret,
        // The cookie holds the OAuth state while the user is at B2C.
        cookie: 'waste-submit-reg-packaging-oauth-state',
        password: cookie.password,
        isSecure: cookie.secure,
        isSameSite: 'Lax',
        // The redirect URI sent to B2C: https when the cookie is secure, and under the
        // proxy's path prefix when there is one.
        location: (request) => getPublicUrl(request, request.path)
      })
    }
  }
}
