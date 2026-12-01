import { config } from '#/config/config.js'
import { SIGN_IN_PATH, SIGN_OUT_PATH } from '#/server/auth/constants.js'

// Everything else requires the user to be signed in.
const PUBLIC_PATHS = new Set([
  '/health',
  '/cookies',
  '/favicon.ico',
  SIGN_IN_PATH,
  SIGN_OUT_PATH
])

export function isPublicPath(path) {
  const assetPath = config.get('assetPath')

  return (
    PUBLIC_PATHS.has(path) ||
    path === assetPath ||
    path.startsWith(`${assetPath}/`)
  )
}
