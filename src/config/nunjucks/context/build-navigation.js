import { translate } from '#/server/common/helpers/i18n/translate.js'
import { REPORT_PACKAGING_DATA_PATH } from '#/server/routes/report-packaging-data/paths.js'

/**
 * @param {import('@hapi/hapi').Request} request
 * @param {'en' | 'cy'} locale - the page's language
 * @param {(path: string) => string} pageHref - a link to one of this service's paths, in the
 *   page's language (context.js)
 */
export function buildNavigation(request, locale, pageHref) {
  return [
    {
      text: translate(locale, 'common.nav.home'),
      href: pageHref(REPORT_PACKAGING_DATA_PATH),
      current: request?.path === REPORT_PACKAGING_DATA_PATH
    }
  ]
}
