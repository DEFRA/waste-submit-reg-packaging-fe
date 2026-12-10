import {
  reportPackagingDataSubmitController,
  reportPackagingDataSubmitPageController,
  reportPackagingDataUploadSuccessController
} from './controller.js'
import {
  REPORT_PACKAGING_DATA_SUBMIT_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_SUCCESS_PATH
} from './paths.js'

/**
 * The end of the submit packaging data journey: submitting the packaging data, then the packaging
 * report submitted page. A plugin of its own, beside the journey's other routes
 * (../index.js), so the two can change without touching each other.
 * These routes are registered in src/server/plugins/router.js.
 */
export const reportPackagingDataSubmit = {
  plugin: {
    name: 'report-packaging-data-submit',
    register(server) {
      server.route([
        {
          method: 'GET',
          path: REPORT_PACKAGING_DATA_SUBMIT_PATH,
          ...reportPackagingDataSubmitPageController
        },
        {
          method: 'POST',
          path: REPORT_PACKAGING_DATA_SUBMIT_PATH,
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
