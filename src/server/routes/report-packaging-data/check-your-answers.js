import { Readable } from 'node:stream'

import Boom from '@hapi/boom'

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
  checkYourAnswersPath,
  packagingDataErrorPath,
  pathWithQuery,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH,
  REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH,
  submittedPath
} from './paths.js'

/** The first hour (on a 24-hour clock) that is pm. */
const NOON_HOUR = 12

/** A link to one of this service's pages, in the request's language (see locale-url.js). */
function pageHref(request, path) {
  return localeUrlFor(request, withForwardedPrefix(request, path))
}

/**
 * A date and time as GOV.UK writes them, in UK time: "13 November 2026, 11:34am".
 *
 * @param {string} locale
 * @param {string} [isoDateTime]
 */
function dateAndTimeText(locale, isoDateTime) {
  if (!isoDateTime) {
    return ''
  }

  const date = new Date(isoDateTime)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat(locale === 'cy' ? 'cy' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Europe/London'
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value])
  )

  // am or pm from the hour, not from Intl's day period, whose text differs between languages.
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: 'Europe/London'
    }).format(date)
  )
  const dayPeriod =
    hour < NOON_HOUR
      ? translate(locale, 'common.dateTime.am')
      : translate(locale, 'common.dateTime.pm')

  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}${dayPeriod}`
}

/** The name and value of the "Check and submit" page's confirmation checkbox. */
const CONFIRMATION_FIELD = 'packaging-data-confirmation'
const CONFIRMED = 'confirmed'

/**
 * The rows of "Check and submit", each a label and its value: the period, the file (a link that
 * downloads it), its warnings and when it was sent.
 */
function uploadSummary(
  request,
  locale,
  { packagingSubmissionId, periodText, file }
) {
  return {
    reportPeriod: {
      label: translate(
        locale,
        'reportPackagingData.checkYourAnswers.reportPeriod'
      ),
      text: periodText
    },
    uploadedFile: {
      label: translate(
        locale,
        'reportPackagingData.checkYourAnswers.uploadedFile'
      ),
      name: file.fileName,
      // In the page's language, like every link: a file the backend no longer has is "Page not
      // found", in that language.
      href: pageHref(
        request,
        pathWithQuery(REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH, {
          submission: packagingSubmissionId,
          file: file.id
        })
      )
    },
    warnings: {
      label: translate(locale, 'reportPackagingData.checkYourAnswers.warnings'),
      text: String(file.warningCount ?? 0)
    },
    uploadedAt: {
      label: translate(
        locale,
        'reportPackagingData.checkYourAnswers.uploadedAt'
      ),
      text: dateAndTimeText(locale, file.sentAt)
    }
  }
}

/**
 * Shows "Check and submit" for a submission the backend says is ready to submit. One that has
 * already gone to the regulator goes to its "submitted" page, one whose file has errors to the page
 * that says so, and any other back to choose a period. A submission the backend doesn't have for
 * the user is "Page not found".
 *
 * @param {object} [options]
 * @param {boolean} [options.notConfirmed] - the form was sent without the confirmation ticked
 */
async function checkYourAnswersView(request, h, { notConfirmed = false } = {}) {
  const { submission: packagingSubmissionId } = request.query

  const backend = createBackendApiService(WASTE_SUBMIT_REG_PACKAGING_API)
  const { status, nextStep, cycle, submissionPeriodId } =
    await submissionOrNotFound(
      backend.packagingSubmission(producerUser(request), packagingSubmissionId)
    )

  if (status === SUBMITTED_TO_REGULATOR) {
    return redirectWithLocale(h, request, submittedPath(packagingSubmissionId))
  }

  if (nextStep === 'FixErrors') {
    return redirectWithLocale(
      h,
      request,
      packagingDataErrorPath(packagingSubmissionId)
    )
  }

  if (nextStep !== 'SubmitToRegulator') {
    return redirectWithLocale(h, request, REPORT_PACKAGING_DATA_PATH)
  }

  const period = await dataPeriodOf(submissionPeriodId)

  const locale = getLocale(request)
  const periodText = translate(locale, dataPeriodTextKey(period))
  const file = cycle.latestFile
  const errorMessage = notConfirmed
    ? translate(
        locale,
        'reportPackagingData.checkYourAnswers.errors.notConfirmed'
      )
    : undefined

  return h.view('report-packaging-data/check-your-answers', {
    pageTitle: errorMessage
      ? `${translate(locale, 'reportPackagingData.checkYourAnswers.errorPrefix')} ${translate(locale, 'reportPackagingData.checkYourAnswers.pageTitle')}`
      : translate(locale, 'reportPackagingData.checkYourAnswers.pageTitle'),
    heading: translate(locale, 'reportPackagingData.checkYourAnswers.heading'),
    caption: periodText,
    // Back to the upload page, where the user can send a different file.
    showBackLink: true,
    backLinkHref: pageHref(
      request,
      pathWithQuery(REPORT_PACKAGING_DATA_UPLOAD_PATH, { period })
    ),
    // In the page's language, so an error is shown in it and the redirects that follow keep it.
    formAction: pageHref(request, checkYourAnswersPath(packagingSubmissionId)),
    // The file the user is shown, sent back with the form: the backend refuses to submit if a
    // newer one has been uploaded since.
    fileId: file.id,
    ...uploadSummary(request, locale, {
      packagingSubmissionId,
      periodText,
      file
    }),
    enforcementWarning: translate(
      locale,
      'reportPackagingData.checkYourAnswers.enforcementWarning'
    ),
    warningFallback: translate(
      locale,
      'reportPackagingData.checkYourAnswers.warningFallback'
    ),
    confirmationField: CONFIRMATION_FIELD,
    confirmedValue: CONFIRMED,
    confirmAccurate: translate(
      locale,
      'reportPackagingData.checkYourAnswers.confirmAccurate'
    ),
    submit: translate(locale, 'reportPackagingData.checkYourAnswers.submit'),
    errorSummaryTitle: translate(
      locale,
      'reportPackagingData.checkYourAnswers.errorSummaryTitle'
    ),
    errorMessage
  })
}

/** The backend's status for a submission that is with the regulator. */
const SUBMITTED_TO_REGULATOR = 'SubmittedToRegulator'

/**
 * "Check and submit": what was uploaded, for the user to check before they submit it. Its address
 * names the submission, and the backend says which period that is for.
 *
 * The file name is a link that downloads the file. Who uploaded it isn't shown, as the user's name
 * isn't known until the accounts API is called.
 */
export const reportPackagingDataCheckYourAnswersController = {
  handler(request, h) {
    return checkYourAnswersView(request, h)
  }
}

/**
 * "Submit packaging data" on "Check and submit". The user has to tick the confirmation: without it
 * the page is shown again with an error. With it, the backend is asked to submit the file the user
 * was shown, and the user goes to the "submitted" page.
 *
 * The backend refuses when the file is no longer the latest, or submitting is no longer the next
 * step (another user uploaded or submitted, or this form was sent twice). The user is then sent to
 * "Check and submit" again, which reads the submission afresh and shows where it now stands: "Page
 * not found", for a submission the backend doesn't have for the user.
 */
export const reportPackagingDataSubmitController = {
  async handler(request, h) {
    const { submission: packagingSubmissionId } = request.query
    const { file: fileId, [CONFIRMATION_FIELD]: confirmation } = request.payload

    if (confirmation !== CONFIRMED) {
      return checkYourAnswersView(request, h, { notConfirmed: true })
    }

    const submitted = await createBackendApiService(
      WASTE_SUBMIT_REG_PACKAGING_API
    ).submitPackagingSubmission(
      producerUser(request),
      packagingSubmissionId,
      fileId
    )

    return redirectWithLocale(
      h,
      request,
      submitted
        ? submittedPath(submitted.id)
        : checkYourAnswersPath(packagingSubmissionId)
    )
  }
}

/**
 * Downloads a file the user uploaded, as it was uploaded. The backend holds the file and checks the
 * user acts for the submission's organisation; its answer is passed on as a stream, so a large file
 * is never held in memory here. A file the backend doesn't have is "Page not found".
 */
export const reportPackagingDataUploadedFileController = {
  async handler(request, h) {
    const { submission: packagingSubmissionId, file: fileId } = request.query

    const file = await createBackendApiService(
      WASTE_SUBMIT_REG_PACKAGING_API
    ).packagingFileContent(producerUser(request), packagingSubmissionId, fileId)

    if (!file) {
      throw Boom.notFound('No such uploaded file')
    }

    return h
      .response(Readable.fromWeb(file.body))
      .type(file.headers.get('content-type') ?? 'text/csv')
      .header(
        'Content-Disposition',
        file.headers.get('content-disposition') ?? 'attachment'
      )
  }
}

/**
 * "Packaging report submitted": shown once the submission has gone to the regulator. Its address
 * names the submission. One that hasn't been submitted sends the user back to choose a period, and
 * one the backend doesn't have for the user is "Page not found".
 *
 * The demo's "We have sent you a confirmation email" is left out: no email is sent yet.
 */
export const reportPackagingDataSubmittedController = {
  async handler(request, h) {
    const { submission: packagingSubmissionId } = request.query

    const { status, submissionPeriodId } = await submissionOrNotFound(
      createBackendApiService(
        WASTE_SUBMIT_REG_PACKAGING_API
      ).packagingSubmission(producerUser(request), packagingSubmissionId)
    )

    if (status !== SUBMITTED_TO_REGULATOR) {
      return redirectWithLocale(h, request, REPORT_PACKAGING_DATA_PATH)
    }

    const period = await dataPeriodOf(submissionPeriodId)

    const locale = getLocale(request)

    return h.view('report-packaging-data/upload-success', {
      pageTitle: translate(locale, 'reportPackagingData.submitted.pageTitle'),
      // The panel is the page's heading, so there is no trail above it.
      showBreadcrumbs: false,
      panelTitle: translate(locale, 'reportPackagingData.submitted.pageTitle'),
      period: translate(locale, dataPeriodTextKey(period)),
      whatHappensNext: translate(
        locale,
        'reportPackagingData.submitted.whatHappensNext'
      ),
      sentToRegulator: translate(
        locale,
        'reportPackagingData.submitted.sentToRegulator'
      ),
      viewStatus: translate(locale, 'reportPackagingData.submitted.viewStatus'),
      viewStatusLink: translate(
        locale,
        'reportPackagingData.submitted.viewStatusLink'
      ),
      mustApprove: translate(
        locale,
        'reportPackagingData.submitted.mustApprove'
      ),
      returnHome: translate(locale, 'reportPackagingData.submitted.returnHome'),
      homeHref: pageHref(request, REPORT_PACKAGING_DATA_PATH)
    })
  }
}
