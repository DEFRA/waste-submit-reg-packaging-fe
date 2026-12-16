import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'

export const v101PeriodCaption = 'January to June 2026 (2027-H1)'
export const v101PeriodLabel = 'January to June 2026'
export const v101HomeTitle = 'Report packaging data'

export function v101Path(request, slug) {
  return withForwardedPrefix(request, `/demo/v101-${slug}`)
}

export function v101BaseContext(request) {
  return {
    caption: v101PeriodCaption,
    periodLabel: v101PeriodLabel,
    homePageTitle: v101HomeTitle,
    homePageHref: v101Path(request, 'producer-dashboard')
  }
}
