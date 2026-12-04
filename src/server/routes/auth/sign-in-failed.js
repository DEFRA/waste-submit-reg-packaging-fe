import { config } from '#/config/config.js'
import { IdTokenError } from '#/server/auth/azure-ad-b2c.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const SIGN_IN_FAILED = 'Sorry, there is a problem signing you in'

/**
 * Logs why sign-in failed, and shows the user the sign-in error page.
 */
export function signInFailed(request, h, reason) {
  const { error } = request.auth
  // The code says why an ID token was refused (see IdTokenError), and is safe to log anywhere.
  const details = error instanceof IdTokenError ? { code: error.code } : {}

  // Other error details can include tokens and personal data, so they are only logged locally.
  if (error && !config.get('isProduction')) {
    details.err = error
  }

  request.logger.warn(details, reason)

  return h
    .view('error/index', {
      pageTitle: `Error: ${SIGN_IN_FAILED}`,
      heading: SIGN_IN_FAILED,
      message: 'Try again later.'
    })
    .code(statusCodes.unauthorized)
}
