import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import {
  localeUrlFor,
  redirectWithLocale
} from '#/server/common/helpers/i18n/locale-url.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import {
  createBackendApiService,
  WASTE_SUBMIT_REG_PACKAGING_API
} from '#/server/services/backend-api.service.js'
import {
  dataPeriodOf,
  dataPeriodTextKey,
  producerUser,
  submissionOrNotFound
} from './data-period.js'
import { REPORT_PACKAGING_DATA_PATH } from './paths.js'

/**
 * "File cannot be uploaded": the backend found errors in the file, so it can't be submitted. Its
 * address names the submission. One whose next step isn't to fix errors sends the user back to
 * choose a period, and one the backend doesn't have for the user is "Page not found".
 *
 * It says how many errors there are, not what they are. The demo's links to download the check
 * results and to list the errors are left out until those pages are built.
 */
export const reportPackagingDataErrorController = {
  async handler(request, h) {
    const { nextStep, cycle, submissionPeriodId } = await submissionOrNotFound(
      createBackendApiService(
        WASTE_SUBMIT_REG_PACKAGING_API
      ).packagingSubmission(producerUser(request), request.query.submission)
    )

    if (nextStep !== 'FixErrors') {
      return redirectWithLocale(h, request, REPORT_PACKAGING_DATA_PATH)
    }

    const period = await dataPeriodOf(submissionPeriodId)

    const locale = getLocale(request)
    const { errorCount } = cycle.latestFile

    return h.view('report-packaging-data/check-packaging-data-error', {
      // The default trail ends with the page's title, which starts "Error:".
      showBreadcrumbs: false,
      pageTitle: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.pageTitle'
      ),
      caption: translate(locale, dataPeriodTextKey(period)),
      heading: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.heading'
      ),
      weFound: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.weFound'
      ),
      errors: translate(
        locale,
        errorCount === 1
          ? 'reportPackagingData.checkPackagingDataError.errors.one'
          : 'reportPackagingData.checkPackagingDataError.errors.other',
        { count: new Intl.NumberFormat('en-GB').format(errorCount) }
      ),
      whatToDo: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.whatToDo'
      ),
      fixTheErrors: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.fixTheErrors'
      ),
      returnLink: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.returnLink'
      ),
      returnHref: localeUrlFor(
        request,
        withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
      ),
      uploadACorrectFile: translate(
        locale,
        'reportPackagingData.checkPackagingDataError.uploadACorrectFile'
      )
    })
  }
}
