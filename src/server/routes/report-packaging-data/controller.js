import Boom from '@hapi/boom'

import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import {
  dataCollectionPeriods,
  describeDataCollectionPeriod,
  findDataCollectionPeriod
} from './data-collection-periods.js'
import {
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH
} from './paths.js'

const PAGE_HEADING = 'Report packaging data'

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
 * The journey's start page for the chosen data collection period. A placeholder until SUB-437
 * builds the real page.
 */
export const reportPackagingDataStartController = {
  handler(request, h) {
    const period = findDataCollectionPeriod(request.query.period)

    if (!period) {
      throw Boom.notFound('Unknown data collection period')
    }

    return h.view('report-packaging-data/start', {
      pageTitle: PAGE_HEADING,
      heading: PAGE_HEADING,
      caption: describeDataCollectionPeriod(period),
      breadcrumbs: [
        {
          text: 'Packaging EPR',
          href: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
        },
        {
          text: PAGE_HEADING
        }
      ]
    })
  }
}
