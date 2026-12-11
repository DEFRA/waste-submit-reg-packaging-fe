import Blankie from 'blankie'

import { config } from '#/config/config.js'

/**
 * The origin of Azure AD B2C, where users sign in, or none when it isn't configured.
 */
function b2cOrigins() {
  const instance = config.get('auth.azureAdB2c.instance')

  try {
    return instance ? [new URL(instance).origin] : []
  } catch {
    // A setting that isn't a URL: sign-in fails for its own reasons, and the policy names no host.
    return []
  }
}

/**
 * Where a form may post to, and where the browser may be redirected after posting one.
 *
 * The packaging file upload form posts straight to the CDP uploader. In CDP that is a path on this
 * service's own host, so 'self' covers it. Run locally the uploader is on another port, which has
 * to be named.
 *
 * Azure AD B2C is named because a browser can end up there after that form is sent. The uploader
 * sends the browser back to this service, and if the session has ended since the form was shown,
 * this service sends it on to sign in. Chrome applies form-action to every redirect that follows a
 * form, so without B2C here it blocks the sign-in and leaves the user on the upload page.
 */
function formActionSources() {
  const uploaderUrl = config.get('cdpUploader.url')
  const uploaderOrigins =
    config.get('isProduction') || !uploaderUrl
      ? []
      : [new URL(uploaderUrl).origin]

  return ['self', ...uploaderOrigins, ...b2cOrigins()]
}

/**
 * Manage content security policies.
 * @satisfies {import('@hapi/hapi').Plugin}
 */
const contentSecurityPolicy = {
  plugin: Blankie,
  options: {
    defaultSrc: ['self'],
    connectSrc: [
      'self',
      'wss',
      'data:',
      'https://www.google.com',
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://*.googletagmanager.com'
    ],
    imgSrc: ['self', 'data:'],
    mediaSrc: ['self'],
    frameSrc: ['https://www.googletagmanager.com'],
    fontSrc: ['self', 'data:'],
    objectSrc: ['none'],
    scriptSrc: [
      'self',
      "'sha256-GUQ5ad8JK5KmEWmROf3LZd9ge94daqNvd8xy9YS1iDw='",
      'https://*.googletagmanager.com',
      'https://*.google-analytics.com'
    ],
    styleSrc: ['self'],
    frameAncestors: ['none'],
    formAction: formActionSources(),
    manifestSrc: ['self'],
    generateNonces: true
  }
}

export { contentSecurityPolicy }
