import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import {
  localeUrlFor,
  redirectWithLocale
} from '#/server/common/helpers/i18n/locale-url.js'
import { pageI18n, translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import {
  createBackendApiService,
  WASTE_SUBMIT_REG_PACKAGING_API
} from '#/server/services/backend-api.service.js'
import { dataPeriodOf, dataPeriodTextKey, producerUser } from './data-period.js'
import { REPORT_PACKAGING_DATA_PATH } from './paths.js'

/**
 * "File cannot be uploaded": the backend found errors in the file, so it can't be submitted. Its
 * address names the submission. One whose next step isn't to fix errors sends the user back to
 * choose a period.
 *
 * It says how many errors there are, not what they are. The demo's links to download the check
 * results and to list the errors are left out until those pages are built.
 */
export const reportPackagingDataErrorController = {
  async handler(request, h) {
    const { nextStep, cycle, submissionPeriodId } =
      await createBackendApiService(
        WASTE_SUBMIT_REG_PACKAGING_API
      ).packagingSubmission(producerUser(request), request.query.submission)

    if (nextStep !== 'FixErrors') {
      return redirectWithLocale(h, request, REPORT_PACKAGING_DATA_PATH)
    }

    const period = await dataPeriodOf(submissionPeriodId)

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.checkPackagingDataError')
    const { errorCount } = cycle.latestFile

    return h.view('report-packaging-data/check-packaging-data-error', {
      pageTitle: t('pageTitle'),
      caption: translate(locale, dataPeriodTextKey(period)),
      heading: t('heading'),
      weFound: t('weFound'),
      errors: t(errorCount === 1 ? 'errors.one' : 'errors.other', {
        count: new Intl.NumberFormat('en-GB').format(errorCount)
      }),
      whatToDo: t('whatToDo'),
      fixTheErrors: t('fixTheErrors'),
      returnLink: t('returnLink'),
      returnHref: localeUrlFor(
        request,
        withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
      ),
      uploadACorrectFile: t('uploadACorrectFile')
    })
  }
}
