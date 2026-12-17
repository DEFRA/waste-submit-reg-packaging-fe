import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { getServiceStatuses } from './service-statuses.js'

/**
 * The home page. Shows whether each backend accepts this frontend's service-to-service
 * credentials.
 */
export const homeController = {
  async handler(request, h) {
    const serviceStatuses = await getServiceStatuses(request.logger)
    const locale = getLocale(request)

    return h.view('home/index', {
      pageTitle: translate(locale, 'home.pageTitle'),
      heading: translate(locale, 'home.heading'),
      serviceStatuses
    })
  }
}
