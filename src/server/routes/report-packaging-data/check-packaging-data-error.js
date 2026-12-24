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
import {
  pathWithQuery,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH
} from './paths.js'

/** A number as the page writes it, "1,234", for a text's `{{count}}`. */
function count(number) {
  return { count: new Intl.NumberFormat('en-GB').format(number) }
}

/** How many errors were found: the singular text for one, the plural for any other number. */
function errorsText(locale, errorCount) {
  return translate(
    locale,
    errorCount === 1
      ? 'reportPackagingData.checkPackagingDataError.errors.one'
      : 'reportPackagingData.checkPackagingDataError.errors.other',
    count(errorCount)
  )
}

/** How many warnings were found, as `errorsText`. */
function warningsText(locale, warningCount) {
  return translate(
    locale,
    warningCount === 1
      ? 'reportPackagingData.checkPackagingDataError.warnings.one'
      : 'reportPackagingData.checkPackagingDataError.warnings.other',
    count(warningCount)
  )
}

/**
 * The page's text. What is said about warnings is left out when the file has none.
 *
 * The keys are written out in full, not built from a prefix: `npm run lint:i18n-keys` only finds a
 * key it can read whole.
 *
 * @param {string} locale
 * @param {{ errorCount: number, warningCount: number }} file
 */
function pageText(locale, { errorCount, warningCount }) {
  const hasWarnings = warningCount > 0

  return {
    pageTitle: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.pageTitle'
    ),
    heading: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.heading'
    ),
    weFound: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.weFound'
    ),
    errors: errorsText(locale, errorCount),
    warnings: hasWarnings ? warningsText(locale, warningCount) : undefined,
    whatToDo: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.whatToDo'
    ),
    fixTheErrors: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.fixTheErrors'
    ),
    checkWarnings: hasWarnings
      ? translate(
          locale,
          'reportPackagingData.checkPackagingDataError.checkWarnings'
        )
      : undefined,
    returnLink: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.returnLink'
    ),
    uploadACorrectFile: translate(
      locale,
      'reportPackagingData.checkPackagingDataError.uploadACorrectFile'
    )
  }
}

/**
 * "File cannot be uploaded": the backend found errors in the file, so it can't be submitted. Its
 * address names the submission. One whose next step isn't to fix errors sends the user back to
 * choose a period, and one the backend doesn't have for the user is "Page not found".
 *
 * It says how many errors there are, and how many warnings when there are some, not what they are.
 * The demo's links to download the check results and to list the errors are left out until those
 * pages are built.
 *
 * Its link and its back link go to the upload page for the submission's period, where the user
 * uploads the corrected file.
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

    const uploadHref = localeUrlFor(
      request,
      withForwardedPrefix(
        request,
        pathWithQuery(REPORT_PACKAGING_DATA_UPLOAD_PATH, { period })
      )
    )

    return h.view('report-packaging-data/check-packaging-data-error', {
      // The default trail ends with the page's title, which starts "Error:".
      showBreadcrumbs: false,
      showBackLink: true,
      backLinkHref: uploadHref,
      caption: translate(locale, dataPeriodTextKey(period)),
      returnHref: uploadHref,
      ...pageText(locale, cycle.latestFile)
    })
  }
}
