import { config } from '#/config/config.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import { REPORT_PACKAGING_DATA_PATH } from '#/server/routes/report-packaging-data/paths.js'

export function buildNavigation(request) {
  return [
    {
      text: 'Home',
      href: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH),
      current: request?.path === REPORT_PACKAGING_DATA_PATH
    },
    {
      text: 'Manage account',
      href: config.get('manageAccountUrl')
    }
  ]
}
