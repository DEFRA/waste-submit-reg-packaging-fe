import {
  reportPackagingDataCheckingFileController,
  reportPackagingDataCheckYourAnswersController,
  reportPackagingDataController,
  reportPackagingDataStartController,
  reportPackagingDataUploadController
} from './controller.js'
import Joi from 'joi'

import { pageQuery } from '#/server/common/helpers/validation/page-parameters.js'
import { dataPeriodCode, requireOpenDataPeriod } from './data-period.js'
import {
  REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
  REPORT_PACKAGING_DATA_CHECKING_FILE_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH
} from './paths.js'

/**
 * A page about one data period, named by `?period=`. A missing or malformed period is "Page not
 * found", before anything else runs. So is a period this user can't report for now, which the
 * backend decides.
 */
const forAnOpenDataPeriod = {
  validate: {
    query: pageQuery({ period: dataPeriodCode.required() })
  },
  pre: [{ method: requireOpenDataPeriod, assign: 'dataPeriod' }]
}

/**
 * The submit packaging data journey: choosing the data collection period to report for, the
 * journey's start page, uploading the packaging data file, waiting while it is checked, then
 * checking the upload.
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
          options: forAnOpenDataPeriod,
          ...reportPackagingDataStartController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_UPLOAD_PATH,
          options: forAnOpenDataPeriod,
          ...reportPackagingDataUploadController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_CHECKING_FILE_PATH,
          // `?upload=` is the reference the upload page made for the upload this page waits for.
          options: {
            validate: { query: pageQuery({ upload: Joi.string().guid() }) }
          },
          ...reportPackagingDataCheckingFileController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
          ...reportPackagingDataCheckYourAnswersController
        }
      ])
    }
  }
}
