import path from 'path'
import hapi from '@hapi/hapi'
import Scooter from '@hapi/scooter'

import { router } from './plugins/router.js'
import { config } from '#/config/config.js'
import { pulse } from './plugins/pulse.js'
import { catchAll } from './common/helpers/errors.js'
import { pageParameterFailAction } from './common/helpers/validation/page-parameters.js'
import { nunjucksConfig } from '#/config/nunjucks/nunjucks.js'
import { requestTracing } from './plugins/request-tracing.js'
import { requestLogger } from './plugins/request-logger.js'
import { sessionCache } from './plugins/session-cache.js'
import { getCacheEngine } from './common/helpers/session-cache/cache-engine.js'
import { secureContext } from '@defra/hapi-secure-context'
import { contentSecurityPolicy } from './plugins/content-security-policy.js'
import { metrics } from '@defra/cdp-metrics'
import { cookieConsent } from '#/server/plugins/cookie-consent.js'
import { csrf } from '#/server/plugins/csrf.js'
import { azureAdB2cAuth } from '#/server/plugins/azure-ad-b2c-auth.js'
import { requireAuth } from '#/server/plugins/require-auth.js'
import { forwardedPrefixRedirects } from './plugins/forwarded-prefix-redirects.js'
import { setupProxy } from './common/helpers/proxy/setup-proxy.js'

/**
 * @param {object} [options]
 * @param {object} [options.authPlugin] - registers the sign-in strategy. Tests replace it with
 *   one that signs in a mock user, so they do not need Azure AD B2C.
 */
export async function createServer({ authPlugin = azureAdB2cAuth } = {}) {
  setupProxy()
  const server = hapi.server({
    host: config.get('host'),
    port: config.get('port'),
    routes: {
      validate: {
        options: {
          abortEarly: false
        },
        // A bad query or path parameter is "Page not found" on every page.
        failAction: pageParameterFailAction
      },
      files: {
        relativeTo: path.resolve(config.get('root'), '.public')
      },
      security: {
        hsts: {
          maxAge: 31536000,
          includeSubDomains: true,
          preload: false
        },
        // 0 turns off the old browsers' XSS filter, which could itself be used for attacks; the CSP protects instead.
        xss: 'disabled',
        referrer: 'strict-origin-when-cross-origin',
        noSniff: true,
        xframe: true
      }
    },
    router: {
      stripTrailingSlash: true
    },
    cache: [
      {
        name: config.get('session.cache.name'),
        engine: getCacheEngine(config.get('session.cache.engine'))
      }
    ],
    state: {
      strictHeader: false
    }
  })
  await server.register([
    requestLogger,
    requestTracing,
    metrics,
    secureContext,
    pulse,
    contentSecurityPolicy,
    sessionCache,
    authPlugin,
    requireAuth,
    forwardedPrefixRedirects,
    nunjucksConfig,
    Scooter,
    csrf,
    cookieConsent,
    router // Register all the controllers/routes defined in src/server/router.js
  ])

  // catchAll replaces an error with a rendered error page. It must run before
  // the hooks that fill in every page: blankie adds the Content-Security-Policy
  // header (and the nonces the view uses), crumb adds the anti-CSRF token, and
  // cookie-consent adds the user's cookie choice. Each only acts on a rendered
  // page, so after them an error page would have no CSP, and a cookie banner
  // that shows after the user has chosen and can't be submitted.
  server.ext('onPreResponse', catchAll, {
    before: ['blankie', '@hapi/crumb', 'cookie-consent']
  })

  return server
}
