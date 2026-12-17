import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { localeUrlFor } from '#/server/common/helpers/i18n/locale-url.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'

/**
 * A GDS styled example about page controller.
 * Provided as an example, remove or modify as required.
 */
export const aboutController = {
  handler(request, h) {
    const locale = getLocale(request)

    return h.view('about/index', {
      pageTitle: translate(locale, 'about.pageTitle'),
      heading: translate(locale, 'about.heading'),
      showBreadcrumbs: true,
      breadcrumbs: [
        {
          text: translate(locale, 'common.nav.home'),
          href: localeUrlFor(request, withForwardedPrefix(request, '/'))
        },
        {
          text: translate(locale, 'about.heading')
        }
      ]
    })
  }
}
