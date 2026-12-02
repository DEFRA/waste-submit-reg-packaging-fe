import {
  reportPackagingDataConfirmPeriodController,
  reportPackagingDataController,
  reportPackagingDataStartController
} from './controller.js'
import {
  REPORT_PACKAGING_DATA_CONFIRM_PERIOD_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH
} from './paths.js'

/**
 * The start of the submit packaging data journey: choosing the data collection period to report
 * for, the journey's start page, then confirming the period.
 * These routes are registered in src/server/plugins/router.js.
 */
export const reportPackagingData = {
  plugin: {
    name: 'report-packaging-data',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_PATH,
          ...reportPackagingDataController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_START_PATH,
          ...reportPackagingDataStartController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_CONFIRM_PERIOD_PATH,
          ...reportPackagingDataConfirmPeriodController
        }
      ])
    }
  }
}
