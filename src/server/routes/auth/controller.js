import { config } from '#/config/config.js'
import { getSignOutUrl } from '#/server/auth/azure-ad-b2c.js'
import { handleSignInOidc } from '#/server/routes/auth/sign-in-oidc.js'

export const signInOidcController = {
  handler: handleSignInOidc
}

export const signOutController = {
  handler(request, h) {
    request.yar.reset()

    // As with the sign-in redirect URI, TLS ends in front of the app, so the secure cookie
    // setting decides whether the URI B2C returns the user to is https.
    const protocol = config.get('auth.azureAdB2c.cookie.secure')
      ? 'https'
      : 'http'
    const signOutUrl = getSignOutUrl(`${protocol}://${request.info.host}/`)

    return h.redirect(signOutUrl ?? '/')
  }
}
