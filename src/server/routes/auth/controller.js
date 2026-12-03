import { getPublicUrl, getSignOutUrl } from '#/server/auth/azure-ad-b2c.js'
import { handleSignInOidc } from '#/server/routes/auth/sign-in-oidc.js'

export const signInOidcController = {
  handler: handleSignInOidc
}

export const signOutController = {
  handler(request, h) {
    request.yar.reset()

    // B2C returns the user to this service's home page.
    const signOutUrl = getSignOutUrl(getPublicUrl(request, '/'))

    return h.redirect(signOutUrl ?? '/')
  }
}
