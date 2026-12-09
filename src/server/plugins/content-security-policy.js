import Blankie from 'blankie'

import { config } from '#/config/config.js'

/**
 * Where a form may post to. The packaging file upload form posts straight to the CDP uploader. In
 * CDP that is a path on this service's own host, so 'self' covers it. Run locally the uploader is
 * on another port, which has to be named.
 */
function formActionSources() {
  const uploaderUrl = config.get('cdpUploader.url')

  return config.get('isProduction') || !uploaderUrl
    ? ['self']
    : ['self', new URL(uploaderUrl).origin]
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
