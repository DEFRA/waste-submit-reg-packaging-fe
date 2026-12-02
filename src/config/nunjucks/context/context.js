import path from 'node:path'
import { readFileSync } from 'node:fs'

import { config } from '#/config/config.js'
import { buildLanguageSwitcherUrls } from './build-language-switcher.js'
import { buildNavigation } from './build-navigation.js'
import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { createLogger } from '#/server/common/helpers/logging/logger.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import { REPORT_PACKAGING_DATA_PATH } from '#/server/routes/report-packaging-data/paths.js'

const logger = createLogger()
const assetPath = config.get('assetPath')
const manifestPath = path.join(
  config.get('root'),
  '.public/.vite/manifest.json'
)

const googleTagManagerKey = config.get('googleAnalytics.googleTagManagerKey')
if (!googleTagManagerKey && config.get('isProduction')) {
  logger.warn('Analytics googleTagManagerKey not set')
}

let viteManifest

export function context(request) {
  if (config.get('isProduction') && !viteManifest) {
    try {
      viteManifest = JSON.parse(readFileSync(manifestPath, 'utf-8'))
    } catch (error) {
      logger.error(`Vite ${path.basename(manifestPath)} not found`)
    }
  }

  const externalAssetPath = withForwardedPrefix(request, assetPath)

  return {
    assetPath: `${externalAssetPath}/assets`,
    // The page language: ?lang=cy, or the language chosen earlier in the session. Templates
    // show text in it with t(locale, "<key>").
    locale: getLocale(request),
    serviceName: config.get('serviceName'),
    // The service name links to the same page as Home, as in waste-obligations-frontend.
    serviceUrl: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH),
    cookiesHref: withForwardedPrefix(request, '/cookies'),
    feedbackUrl: config.get('feedbackUrl'),
    cookieName: config.get('cookieConsent.name'),
    googleTagManagerKey,
    breadcrumbs: [],
    languageSwitcher: buildLanguageSwitcherUrls(request),
    navigation: buildNavigation(request),
    getAssetPath(asset) {
      if (!config.get('isProduction')) {
        return `${externalAssetPath}/${asset}`
      }

      const viteAssetPath = viteManifest?.[asset]?.file
      return `${externalAssetPath}/${viteAssetPath ?? asset}`
    }
  }
}
