import path from 'node:path'
import { readFileSync } from 'node:fs'

import { config } from '#/config/config.js'
import { buildNavigation } from './build-navigation.js'
import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { buildLanguageNavigationItems } from '#/server/common/helpers/i18n/language-navigation.js'
import { localeUrlFor } from '#/server/common/helpers/i18n/locale-url.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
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

// Pages that are the start of the breadcrumb trail, so get no default trail of their own.
const BREADCRUMB_HOME_PATHS = new Set(['/', REPORT_PACKAGING_DATA_PATH])

function isSignedIn(request) {
  try {
    return Boolean(request?.yar?.get('credentials'))
  } catch {
    // Error pages can render before the session is loaded, when yar.get throws.
    return false
  }
}

export function context(request) {
  if (config.get('isProduction') && !viteManifest) {
    try {
      viteManifest = JSON.parse(readFileSync(manifestPath, 'utf-8'))
    } catch (error) {
      logger.error(`Vite ${path.basename(manifestPath)} not found`)
    }
  }

  const externalAssetPath = withForwardedPrefix(request, assetPath)
  const locale = getLocale(request)
  // A link to one of this service's pages, in the page's language (see locale-url.js).
  const pageHref = (servicePath) =>
    localeUrlFor(request, withForwardedPrefix(request, servicePath))

  return {
    assetPath: `${externalAssetPath}/assets`,
    // The page's language. layouts/page.njk sets <html lang> from it, and templates pass it to
    // t(): {{ t(locale, "common.nav.back") }}.
    locale,
    serviceName: translate(locale, 'common.serviceName'),
    serviceUrl: pageHref('/'),
    cookiesHref: pageHref('/cookies'),
    manageAccountHref: config.get('manageAccountUrl'),
    signOutHref: withForwardedPrefix(request, '/sign-out'),
    cookieName: config.get('cookieConsent.name'),
    googleTagManagerKey,
    // Breadcrumbs are on by default. A page with no trail of its own gets Home > its pageTitle
    // (built in layouts/page.njk from breadcrumbHome), unless it shows a back link. A page
    // passes breadcrumbs (two or more items) for its own trail, or showBreadcrumbs: false
    // for none.
    breadcrumbs: [],
    showBreadcrumbs: true,
    breadcrumbHome: BREADCRUMB_HOME_PATHS.has(request?.path)
      ? null
      : {
          text: translate(locale, 'common.nav.home'),
          href: pageHref(REPORT_PACKAGING_DATA_PATH)
        },
    // The English | Cymraeg toggle, on every page. A page whose text isn't translated yet
    // still shows English after switching.
    languageNavigationLabel: translate(locale, 'common.languageSwitcher.label'),
    languageNavigationItems: buildLanguageNavigationItems(request, locale),
    // Leave showBackLink unset. layouts/form.njk defaults it to true, and a
    // page sets false to hide the back link. page.njk treats an unset value as off.
    // Do not default backLinkHref to "#": Design System examples use that as a
    // placeholder only. Controllers pass the logical previous-step URL; without
    // a real href, page.njk hides the back link.
    backLinkText: translate(locale, 'common.nav.back'),
    navigation: buildNavigation(request, locale, pageHref),
    isSignedIn: isSignedIn(request),
    getAssetPath(asset) {
      if (!config.get('isProduction')) {
        return `${externalAssetPath}/${asset}`
      }

      const viteAssetPath = viteManifest?.[asset]?.file
      return `${externalAssetPath}/${viteAssetPath ?? asset}`
    }
  }
}
