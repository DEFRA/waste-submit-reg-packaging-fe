import {
  reportPackagingDataConfirmPeriodController,
  reportPackagingDataController,
  reportPackagingDataStartController
} from './controller.js'
import {
  reportPackagingDataCheckYourAnswersController,
  reportPackagingDataSubmitController,
  reportPackagingDataUploadSuccessController
} from './submit-controller.js'
import { pageQuery } from '#/server/common/helpers/validation/page-parameters.js'
import { dataPeriodCode, requireOpenDataPeriod } from './data-period.js'
import {
  REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
  REPORT_PACKAGING_DATA_CONFIRM_PERIOD_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_SUCCESS_PATH
} from './paths.js'

/**
 * The start of the submit packaging data journey: choosing the data collection period to report
 * for, the journey's start page, then confirming the period. At its end, checking the upload and
 * submitting it, then the packaging report submitted page.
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
          options: {
            // A missing or malformed period is "Page not found", before anything else runs.
            validate: {
              query: pageQuery({ period: dataPeriodCode.required() })
            },
            // So is a period this user can't report for now, which the backend decides.
            pre: [{ method: requireOpenDataPeriod, assign: 'dataPeriod' }]
          },
          ...reportPackagingDataStartController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_CONFIRM_PERIOD_PATH,
          ...reportPackagingDataConfirmPeriodController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
          ...reportPackagingDataCheckYourAnswersController
        },
        {
          method: 'POST',
          path: REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
          ...reportPackagingDataSubmitController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_UPLOAD_SUCCESS_PATH,
          ...reportPackagingDataUploadSuccessController
        }
      ])
    }
  }
}
