/**
 * Azure AD B2C helpers: the settings check, the authority URL, the ID token checks and the
 * sign-out URL.
 */

import { config } from '#/config/config.js'

export const AZURE_AD_B2C_AUTH_STRATEGY = 'azure-ad-b2c'

const MILLISECONDS_PER_SECOND = 1000

/**
 * Why an ID token was refused. The code names the reason and holds nothing from the token, so
 * it is safe to log.
 */
export class IdTokenError extends Error {
  constructor(code) {
    super(code)
    this.name = 'IdTokenError'
    this.code = code
  }
}

function decodeIdTokenClaims(idToken) {
  try {
    return JSON.parse(
      Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8')
    )
  } catch {
    return {}
  }
}

function isIssuedBy(issuer, instance) {
  return (
    URL.canParse(issuer) && new URL(issuer).origin === new URL(instance).origin
  )
}

/**
 * Reads the claims from an ID token, and checks it is a current token that B2C issued to this
 * service for a known user. The signature is not verified: the token comes straight from B2C's
 * token endpoint over TLS, in exchange for the authorisation code.
 *
 * The issuer is matched on B2C's host, as the rest of it holds the tenant's ID, which is not in
 * this service's settings.
 *
 * @throws {IdTokenError} when the token is missing or fails a check
 */
export function readIdTokenProfile(idToken, { instance, clientId }) {
  if (!idToken) {
    throw new IdTokenError('id-token-missing')
  }

  const claims = decodeIdTokenClaims(idToken)

  if (!claims.sub) {
    throw new IdTokenError('id-token-no-sub')
  }

  if (!(claims.exp > Date.now() / MILLISECONDS_PER_SECOND)) {
    throw new IdTokenError('id-token-expired')
  }

  if (![claims.aud].flat().includes(clientId)) {
    throw new IdTokenError('id-token-wrong-audience')
  }

  if (!isIssuedBy(claims.iss, instance)) {
    throw new IdTokenError('id-token-wrong-issuer')
  }

  return claims
}

export function isAzureAdB2cConfigured({
  instance,
  domain,
  userFlow,
  clientId,
  clientSecret
}) {
  return Boolean(instance && domain && userFlow && clientId && clientSecret)
}

export function getB2cAuthority({ instance, domain, userFlow }) {
  return `${instance.replace(/\/+$/, '')}/${domain}/${userFlow}`
}

/**
 * The B2C URL that ends the user's B2C session and then sends them to postLogoutRedirectUri.
 * Returns null when B2C is not configured, as there is no B2C session to end.
 */
export function getSignOutUrl(postLogoutRedirectUri) {
  const settings = config.get('auth.azureAdB2c')

  if (!isAzureAdB2cConfigured(settings)) {
    return null
  }

  const url = new URL(`${getB2cAuthority(settings)}/oauth2/v2.0/logout`)
  url.searchParams.set('post_logout_redirect_uri', postLogoutRedirectUri)

  return url.href
}
