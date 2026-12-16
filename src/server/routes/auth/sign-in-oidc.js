import {
  getLocaleWithoutLang,
  getLocale
} from '#/server/common/helpers/i18n/get-locale.js'
import { localeUrl } from '#/server/common/helpers/i18n/locale-url.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'
import { signInFailed } from '#/server/routes/auth/sign-in-failed.js'

/**
 * Runs before bell, to show the error page when B2C returns the user with an error.
 *
 * Bell only stops for error=access_denied. With any other error and no code it starts sign-in
 * again, so a persistent B2C error would redirect for ever.
 */
export function handleB2cCallbackError(request, h) {
  if (request.query.error) {
    return signInFailed(
      request,
      h,
      'Azure AD B2C returned a sign-in error'
    ).takeover()
  }

  return h.continue
}

/**
 * Runs once bell has exchanged the authorisation code: starts the user's session and returns
 * them to the page they asked for, in the language they were in.
 */
export function handleSignInOidc(request, h) {
  if (!request.auth.isAuthenticated) {
    return signInFailed(request, h, 'Azure AD B2C sign-in failed')
  }

  if (!request.auth.credentials.profile?.sub) {
    return signInFailed(
      request,
      h,
      'Azure AD B2C sign-in completed without a user identifier in the token'
    )
  }

  const returnUrl = request.yar.get('authReturnUrl')
  // Kept for sign-in by plugins/require-auth.js. Read before the reset, which also clears it.
  const locale = getLocale(request)

  // Start a new session, so one created before sign-in cannot be reused afterwards.
  request.yar.reset()
  request.yar.set('credentials', request.auth.credentials)

  // Compared with the language the page gets with no lang (the browser's), so English is carried
  // when the browser would otherwise give Welsh.
  return h.redirect(
    localeUrl(
      isSafeRedirect(returnUrl) ? returnUrl : '/',
      locale,
      getLocaleWithoutLang(request)
    )
  )
}
