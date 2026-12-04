import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { buildLanguageNavigationItems } from '#/server/common/helpers/i18n/language-navigation.js'
import { pageI18n, translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import {
  dataCollectionPeriods,
  describeDataCollectionPeriod,
  findDataCollectionPeriod
} from './data-collection-periods.js'
import {
  REPORT_PACKAGING_DATA_CONFIRM_PERIOD_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH
} from './paths.js'

const PAGE_HEADING = 'Report packaging data'

/** The session key holding the journey's choices, such as the data collection period. */
export const JOURNEY_SESSION_KEY = 'reportPackagingData'

export const GUIDANCE_LINKS = {
  eprForPackaging:
    'https://www.gov.uk/government/collections/extended-producer-responsibility-for-packaging',
  buildACsvFile: 'https://www.gov.uk/guidance/prepare-your-packaging-data-file',
  regulations: 'https://www.legislation.gov.uk/uksi/2024/1332/contents'
}

function startHref(request, period) {
  const query = new URLSearchParams({ period: period.id })

  return withForwardedPrefix(
    request,
    `${REPORT_PACKAGING_DATA_START_PATH}?${query}`
  )
}

/**
 * Lists the data collection periods the producer can report packaging data for. Choosing one
 * starts the journey for that period.
 */
export const reportPackagingDataController = {
  handler(request, h) {
    return h.view('report-packaging-data/index', {
      pageTitle: PAGE_HEADING,
      heading: PAGE_HEADING,
      periods: dataCollectionPeriods.map((period) => ({
        ...period,
        description: describeDataCollectionPeriod(period),
        startHref: startHref(request, period)
      }))
    })
  }
}

/**
 * The journey's start page: guidance to read before reporting packaging data for the chosen
 * period. It sets the journey's data collection period. The page can be shown in Welsh.
 *
 * The route has already checked the period (`requireOpenDataPeriod`, in index.js): a request only
 * gets here for a period this user can report for now.
 */
export const reportPackagingDataStartController = {
  handler(request, h) {
    const period = request.pre.dataPeriod

    // Showing the page again for the same period, for example to change language, keeps the
    // journey's other answers. Choosing a different period starts the journey afresh.
    if (
      request.yar.get(JOURNEY_SESSION_KEY)?.dataCollectionPeriod !== period.id
    ) {
      request.yar.set(JOURNEY_SESSION_KEY, { dataCollectionPeriod: period.id })
    }

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.start')

    return h.view('report-packaging-data/start', {
      htmlLang: locale,
      pageTitle: t('pageTitle'),
      heading: t('heading'),
      caption: translate(locale, period.textKey),
      showBreadcrumbs: true,
      breadcrumbs: [
        {
          text: t('breadcrumbPackagingEpr'),
          href: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
        },
        {
          text: t('heading')
        }
      ],
      languageNavigationItems: buildLanguageNavigationItems(request, locale),
      beforeYouStart: t('beforeYouStart'),
      readTheGuidanceOn: t('readTheGuidanceOn'),
      guidanceLinks: Object.entries(GUIDANCE_LINKS).map(([key, href]) => ({
        text: t(`guidanceLinks.${key}`),
        href
      })),
      aiAssistant: {
        heading: t('aiAssistant.heading'),
        body1: t('aiAssistant.body1'),
        body2: t('aiAssistant.body2')
      },
      startNow: {
        text: t('startNow'),
        href: withForwardedPrefix(
          request,
          REPORT_PACKAGING_DATA_CONFIRM_PERIOD_PATH
        )
      }
    })
  }
}

/**
 * "Do you want to report packaging data for <period>?" A placeholder until SUB-439 builds the
 * real page. Without a period chosen on the start page, it sends the user back to choose one.
 */
export const reportPackagingDataConfirmPeriodController = {
  handler(request, h) {
    const period = findDataCollectionPeriod(
      request.yar.get(JOURNEY_SESSION_KEY)?.dataCollectionPeriod
    )

    if (!period) {
      return h.redirect(
        withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
      )
    }

    const heading = `Do you want to report packaging data for ${describeDataCollectionPeriod(period)}?`

    return h.view('report-packaging-data/confirm-period', {
      pageTitle: heading,
      heading,
      showBackLink: false
    })
  }
}
