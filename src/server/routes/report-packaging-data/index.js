import {
  reportPackagingDataCheckYourAnswersController,
  reportPackagingDataSubmitController,
  reportPackagingDataSubmittedController,
  reportPackagingDataUploadedFileController
} from './check-your-answers.js'
import { reportPackagingDataErrorController } from './check-packaging-data-error.js'
import {
  reportPackagingDataCheckingFileController,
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
  REPORT_PACKAGING_DATA_ERROR_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_SUBMITTED_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH,
  REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH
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
 * A page about one packaging submission, named by `?submission=`. A missing or malformed one is
 * "Page not found". The backend checks the user acts for the submission's organisation, and says
 * which period it is for.
 */
const forASubmission = {
  submission: Joi.string().guid().required()
}

/**
 * The submit packaging data journey: choosing the data collection period to report for, the
 * journey's start page, uploading the packaging data file, waiting while it is checked, checking
 * the upload or being told it has errors, and submitting it to the regulator.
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
          // `?file=` and `?upload=` name the upload this page waits for: the backend's file, and
          // the reference the upload page made. Without them it waits for somebody else's file.
          options: {
            validate: {
              query: pageQuery({
                ...forASubmission,
                file: Joi.string().guid(),
                upload: Joi.string().guid()
              })
            }
          },
          ...reportPackagingDataCheckingFileController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_ERROR_PATH,
          options: { validate: { query: pageQuery(forASubmission) } },
          ...reportPackagingDataErrorController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
          options: { validate: { query: pageQuery(forASubmission) } },
          ...reportPackagingDataCheckYourAnswersController
        },
        {
          method: 'POST',
          path: REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
          // `file` is the file the page showed. The confirmation is absent when it isn't ticked,
          // which the handler answers with the page and an error.
          options: {
            validate: {
              query: pageQuery(forASubmission),
              payload: Joi.object({
                file: Joi.string().guid().required()
              }).unknown(true)
            }
          },
          ...reportPackagingDataSubmitController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH,
          options: {
            validate: {
              query: pageQuery({
                ...forASubmission,
                file: Joi.string().guid().required()
              })
            }
          },
          ...reportPackagingDataUploadedFileController
        },
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_SUBMITTED_PATH,
          options: { validate: { query: pageQuery(forASubmission) } },
          ...reportPackagingDataSubmittedController
        }
      ])
    }
  }
}
