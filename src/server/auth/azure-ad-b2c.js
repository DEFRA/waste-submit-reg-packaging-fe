/**
 * Azure AD B2C helpers: the settings check, the authority URL, the ID token checks, the
 * issuer lookup and the sign-out URL.
 */

import Wreck from '@hapi/wreck'

import { config } from '#/config/config.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'

export const AZURE_AD_B2C_AUTH_STRATEGY = 'azure-ad-b2c'

const MILLISECONDS_PER_SECOND = 1000
const METADATA_TIMEOUT_MILLISECONDS = 10_000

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

/**
 * Reads the claims from an ID token, and checks it is a current token that B2C issued to this
 * service for a known user. The signature is not verified: the token comes straight from B2C's
 * token endpoint over TLS, in exchange for the authorisation code.
 *
 * The issuer must match exactly: it holds the tenant's ID, so a token from another tenant on the
 * same B2C host is refused.
 *
 * @param {string} idToken
 * @param {{ clientId: string, issuer: string }} expected - issuer from B2C's metadata (see createIssuerLookup)
 * @throws {IdTokenError} when the token is missing or fails a check
 */
export function readIdTokenProfile(idToken, { clientId, issuer }) {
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

  if (!issuer || claims.iss !== issuer) {
    throw new IdTokenError('id-token-wrong-issuer')
  }

  return claims
}

async function getMetadata(url) {
  const { payload } = await Wreck.get(url, {
    json: 'force',
    timeout: METADATA_TIMEOUT_MILLISECONDS
  })
  return payload
}

/**
 * Returns a function that gives the issuer B2C puts in this user flow's ID tokens, read from its
 * OpenID Connect metadata. It is read at the first sign-in and kept; if it can't be read, that
 * sign-in fails and the next one tries again.
 *
 * The metadata is B2C's own record of the issuer, so it is right whichever issuer format the user
 * flow is set to, and needs no tenant ID in this service's settings.
 */
export function createIssuerLookup(metadataUrl, fetchMetadata = getMetadata) {
  let issuer

  return async function getIssuer() {
    if (!issuer) {
      try {
        const metadata = await fetchMetadata(metadataUrl)
        if (typeof metadata?.issuer !== 'string' || !metadata.issuer) {
          throw new Error('No issuer in the metadata')
        }
        issuer = metadata.issuer
      } catch {
        throw new IdTokenError('b2c-metadata-unavailable')
      }
    }

    return issuer
  }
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
 * The public URL of a path in this service, for B2C to send the user back to: https when the
 * cookie is secure (TLS ends in front of the app), and under the proxy's X-Forwarded-Prefix.
 */
export function getPublicUrl(request, path) {
  const protocol = config.get('auth.azureAdB2c.cookie.secure')
    ? 'https'
    : 'http'

  return `${protocol}://${request.info.host}${withForwardedPrefix(request, path)}`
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
