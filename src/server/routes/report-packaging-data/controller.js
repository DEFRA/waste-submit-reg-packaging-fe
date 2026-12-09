import { randomUUID } from 'node:crypto'

import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { buildLanguageNavigationItems } from '#/server/common/helpers/i18n/language-navigation.js'
import {
  hasTranslation,
  pageI18n,
  translate
} from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import { config } from '#/config/config.js'
import {
  createBackendApiService,
  WASTE_SUBMIT_REG_PACKAGING_API
} from '#/server/services/backend-api.service.js'
import { trimTrailingSlashes } from '#/server/services/base/base-api.service.js'
import { createCdpUploaderService } from '#/server/services/cdp-uploader.service.js'
import {
  dataCollectionPeriods,
  describeDataCollectionPeriod
} from './data-collection-periods.js'
import { producerUser } from './data-period.js'
import {
  REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
  REPORT_PACKAGING_DATA_CHECKING_FILE_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH
} from './paths.js'

const PAGE_HEADING = 'Report packaging data'

/** The session key holding the journey's choices, such as the data collection period. */
export const JOURNEY_SESSION_KEY = 'reportPackagingData'

/** Where the upload page's "CSV format" link goes. */
export const CSV_FORMAT_GUIDANCE_LINK =
  'https://www.gov.uk/guidance/report-packaging-data-create-your-reporting-file'

/**
 * The file types the CDP uploader is told to accept, by the type the browser sends. A browser on a
 * machine with Excel installed sends a CSV file as `application/vnd.ms-excel`.
 */
export const PACKAGING_FILE_MIME_TYPES = [
  'text/csv',
  'application/vnd.ms-excel'
]

/** The largest packaging file accepted, in bytes: 256MB, as the existing EPR service allows. */
export const PACKAGING_FILE_MAX_BYTES = 268435456

/** How often the "checking your file" page asks again, in seconds. */
export const CHECKING_FILE_REFRESH_SECONDS = 3

/** The session flash holding why the last file was rejected, for the upload page to show once. */
const UPLOAD_ERROR_FLASH = 'reportPackagingDataUploadError'

/** Our own code for a form sent without choosing a file, which the uploader gives no code for. */
const NO_FILE_SELECTED = 'NO_FILE_SELECTED'

/**
 * The uploader's code for a file it could not take. Also what the user is told when no result came in
 * time (the backend marks that file Failed), and when the file kept was another upload's.
 */
const FILE_UPLOAD_FAILED = 'FILE_UPLOAD_FAILED'

export const GUIDANCE_LINKS = {
  eprForPackaging:
    'https://www.gov.uk/government/collections/extended-producer-responsibility-for-packaging',
  buildACsvFile: 'https://www.gov.uk/guidance/prepare-your-packaging-data-file',
  regulations: 'https://www.legislation.gov.uk/uksi/2024/1332/contents'
}

/** The path of a page about one data period, which names it with `?period=`. */
function periodPath(path, periodId) {
  return `${path}?${new URLSearchParams({ period: periodId })}`
}

/** A link to a page about one data period. */
function periodHref(request, path, periodId) {
  return withForwardedPrefix(request, periodPath(path, periodId))
}

function startHref(request, period) {
  return periodHref(request, REPORT_PACKAGING_DATA_START_PATH, period.id)
}

/**
 * The URL the CDP uploader reports a scan result to: the backend's URL, then the path the backend
 * made for this upload.
 */
function callbackUrl(callbackPath) {
  const api = config.get('wasteSubmitRegPackagingApi')
  const baseUrl = trimTrailingSlashes(api.callbackBaseUrl || api.baseUrl)

  return `${baseUrl}${callbackPath}`
}

/**
 * The text for why a file was rejected. The uploader's codes have text in the locale files; a code
 * that doesn't (a new one) gets the general "could not be uploaded" text.
 */
function uploadErrorText(locale, code) {
  const key = `reportPackagingData.upload.errors.${code}`

  return translate(
    locale,
    hasTranslation(key)
      ? key
      : 'reportPackagingData.upload.errors.FILE_UPLOAD_FAILED'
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
 * The journey's start page: guidance to read before reporting packaging data for the chosen
 * period. It sets the journey's data collection period. The page can be shown in Welsh.
 *
 * The route has already checked the period (`requireOpenDataPeriod`, in index.js): a request only
 * gets here for a period this user can report for now.
 */
export const reportPackagingDataStartController = {
  handler(request, h) {
    const period = request.pre.dataPeriod

    // Showing the page again for the same period, for example to change language, keeps the
    // journey's other answers. Choosing a different period starts the journey afresh.
    if (
      request.yar.get(JOURNEY_SESSION_KEY)?.dataCollectionPeriod !== period.id
    ) {
      request.yar.set(JOURNEY_SESSION_KEY, { dataCollectionPeriod: period.id })
    }

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.start')

    return h.view('report-packaging-data/start', {
      htmlLang: locale,
      pageTitle: t('pageTitle'),
      heading: t('heading'),
      caption: translate(locale, period.textKey),
      showBreadcrumbs: true,
      breadcrumbs: [
        {
          text: t('breadcrumbPackagingEpr'),
          href: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
        },
        {
          text: t('heading')
        }
      ],
      languageNavigationItems: buildLanguageNavigationItems(request, locale),
      beforeYouStart: t('beforeYouStart'),
      readTheGuidanceOn: t('readTheGuidanceOn'),
      guidanceLinks: Object.entries(GUIDANCE_LINKS).map(([key, href]) => ({
        text: t(`guidanceLinks.${key}`),
        href
      })),
      aiAssistant: {
        heading: t('aiAssistant.heading'),
        body1: t('aiAssistant.body1'),
        body2: t('aiAssistant.body2')
      },
      startNow: {
        text: t('startNow'),
        href: periodHref(request, REPORT_PACKAGING_DATA_UPLOAD_PATH, period.id)
      }
    })
  }
}

/**
 * The upload page: the user chooses their packaging data file for the period.
 *
 * Showing the page starts the upload. The backend is told first, which creates the packaging
 * submission if this is its first upload, and gives the URL the CDP uploader reports to. The
 * uploader is then asked for somewhere to post the file. The form posts straight to the uploader,
 * never to this service; the uploader sends the browser on to the "checking your file" page.
 *
 * While a file is already being uploaded for the submission, the backend starts no other: there is
 * no form to show, and the user is sent to the "checking your file" page to wait for that file's
 * result. That is so from the moment a file is known to have been sent, in any tab or by any user
 * of the organisation, until its result comes or the backend's time limit for it passes.
 *
 * Each showing of the page makes its own reference for the upload. It goes to the uploader, which
 * sends it back to the backend with the file's result, and into the address of the "checking" page.
 * Two upload pages can be open before either file is sent (a second tab, or another user of the
 * organisation) and the backend keeps only the first file to finish: the reference is how the
 * "checking" page knows whether the file kept is the one this page sent.
 *
 * The route has already checked the period (`requireOpenDataPeriod`, in index.js).
 */
export const reportPackagingDataUploadController = {
  async handler(request, h) {
    const period = request.pre.dataPeriod

    const upload = await createBackendApiService(
      WASTE_SUBMIT_REG_PACKAGING_API
    ).startPackagingFileUpload(producerUser(request), {
      submissionPeriod: period.submissionPeriod
    })

    if (upload.uploadInProgress) {
      // The session is left with no upload of its own: this page didn't send the file being waited for.
      request.yar.set(JOURNEY_SESSION_KEY, {
        dataCollectionPeriod: period.id,
        packagingSubmissionId: upload.packagingSubmissionId
      })

      return h.redirect(REPORT_PACKAGING_DATA_CHECKING_FILE_PATH)
    }

    const uploadReference = randomUUID()

    const { uploadId, uploadUrl } = await createCdpUploaderService().initiate({
      redirect: withForwardedPrefix(
        request,
        `${REPORT_PACKAGING_DATA_CHECKING_FILE_PATH}?${new URLSearchParams({ upload: uploadReference })}`
      ),
      callback: callbackUrl(upload.callbackPath),
      metadata: { uploadReference },
      mimeTypes: PACKAGING_FILE_MIME_TYPES,
      maxFileSize: PACKAGING_FILE_MAX_BYTES
    })

    request.yar.set(JOURNEY_SESSION_KEY, {
      dataCollectionPeriod: period.id,
      packagingSubmissionId: upload.packagingSubmissionId,
      uploadId,
      uploadReference
    })

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.upload')
    const [errorCode] = request.yar.flash(UPLOAD_ERROR_FLASH)
    const errorMessage = errorCode
      ? uploadErrorText(locale, errorCode)
      : undefined

    return h.view('report-packaging-data/packaging-report-upload', {
      htmlLang: locale,
      pageTitle: errorMessage
        ? `${t('errorPrefix')} ${t('pageTitle')}`
        : t('pageTitle'),
      // The page writes its own caption and heading, below the error summary.
      headingMode: 'none',
      heading: t('heading'),
      caption: translate(locale, period.textKey),
      backLinkHref: startHref(request, period),
      formAction: uploadUrl,
      formEnctype: 'multipart/form-data',
      // The form goes to the uploader, which has no use for our CSRF token and would store it.
      omitCrumb: true,
      buttonText: t('upload'),
      preventDoubleClick: true,
      fileMustBeIn: t('fileMustBeIn'),
      csvFormat: { text: t('csvFormat'), href: CSV_FORMAT_GUIDANCE_LINK },
      chooseFile: t('chooseFile'),
      errorSummaryTitle: t('errorSummaryTitle'),
      errorMessage
    })
  }
}

/**
 * "Checking packaging data file": where the CDP uploader sends the browser once it has the file.
 * The file is then scanned, stored and checked, which the backend hears about from the uploader.
 *
 * The page asks the backend what the producer does next and goes where it says. While the answer
 * is "wait", it shows a spinner and reloads itself (a meta refresh in the view, no JavaScript).
 *
 * The page's address names the upload it is waiting for (`?upload=`, the reference the upload page
 * made): the uploader sent the browser here, so the file has been sent. The page tells the backend
 * so each time it asks. From the first time, the backend lets no other upload start, and gives the
 * uploader a time limit to report the result. Past the limit the backend marks the file Failed, and
 * the user is sent back to upload again, told the file could not be uploaded. This page keeps no
 * clock of its own.
 *
 * When the backend has kept the file of another upload, this one's file was not uploaded, and the
 * user is sent back to upload again, told so. A backend that names no upload is believed.
 *
 * One case the backend never hears about: the form sent without a file. The uploader says so when
 * asked, and the user is sent back to choose one. The backend isn't told a file was sent.
 *
 * With no `?upload=`, the page is waiting for a file it didn't send (the upload page sends the user
 * here while another upload is in progress). It only reads the submission.
 */
export const reportPackagingDataCheckingFileController = {
  async handler(request, h) {
    const journey = request.yar.get(JOURNEY_SESSION_KEY)

    // A redirect is given this service's own path: the forwarded prefix is added for every
    // redirect in one place (plugins/forwarded-prefix-redirects.js).
    if (!journey?.packagingSubmissionId) {
      return h.redirect(REPORT_PACKAGING_DATA_PATH)
    }

    const ownUpload = request.query.upload
    const uploadPath = periodPath(
      REPORT_PACKAGING_DATA_UPLOAD_PATH,
      journey.dataCollectionPeriod
    )
    const uploadAgain = (errorCode) => {
      request.yar.flash(UPLOAD_ERROR_FLASH, errorCode)

      return h.redirect(uploadPath)
    }

    if (await wasSentWithoutAFile(journey, ownUpload)) {
      return uploadAgain(NO_FILE_SELECTED)
    }

    const backend = createBackendApiService(WASTE_SUBMIT_REG_PACKAGING_API)
    const user = producerUser(request)
    const submission = ownUpload
      ? await backend.recordPackagingFileSent(
          user,
          journey.packagingSubmissionId
        )
      : await backend.packagingSubmission(user, journey.packagingSubmissionId)

    if (submission.nextStep === 'AwaitFileCheck') {
      return checkingFileView(request, h)
    }

    const errorCode = whyUploadAgain(submission, ownUpload)

    return errorCode
      ? uploadAgain(errorCode)
      : h.redirect(REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH)
  }
}

/**
 * Whether the upload this page is waiting for was a form sent with no file, which only the uploader
 * knows. Asked before the backend is told a file was sent, because none was.
 */
function wasSentWithoutAFile(journey, ownUpload) {
  // The session knows its newest upload only, and none at all when it is waiting for another's file.
  // An older one, in another tab, has `?upload=` to go by.
  const isNewestUpload = !ownUpload || ownUpload === journey.uploadReference

  return (
    Boolean(journey.uploadId) &&
    isNewestUpload &&
    createCdpUploaderService().wasSentWithoutAFile(journey.uploadId)
  )
}

/**
 * Once the backend has a file's result: why the user must upload again, as the error to show on the
 * upload page, or undefined when the file is theirs and was stored.
 */
function whyUploadAgain(submission, ownUpload) {
  const latestFile = submission.cycle?.latestFile

  // The result is for another upload than this page's: this one's file was sent second and was not
  // kept.
  const keptUpload = latestFile?.uploadReference

  if (ownUpload && keptUpload && keptUpload !== ownUpload) {
    return FILE_UPLOAD_FAILED
  }

  // The uploader's result didn't come within the backend's time limit.
  if (latestFile?.status === 'Failed') {
    return FILE_UPLOAD_FAILED
  }

  // The uploader didn't store the file: it was rejected, or none was chosen.
  if (submission.nextStep === 'UploadFile') {
    return latestFile?.rejectionCode ?? NO_FILE_SELECTED
  }

  return undefined
}

/** The "checking" page itself: a spinner, and a meta refresh that asks again. */
function checkingFileView(request, h) {
  const locale = getLocale(request)
  const t = pageI18n(locale, 'reportPackagingData.checkingFile')

  return h.view('report-packaging-data/checking-packaging-data-file', {
    htmlLang: locale,
    pageTitle: t('pageTitle'),
    heading: t('heading'),
    takesAFewSeconds: t('takesAFewSeconds'),
    doNotClose: t('doNotClose'),
    loading: t('loading'),
    refreshSeconds: CHECKING_FILE_REFRESH_SECONDS
  })
}

/**
 * "Check your upload". A placeholder: the heading only, until the page is built. Without an
 * upload in this session, it sends the user back to choose a period.
 */
export const reportPackagingDataCheckYourAnswersController = {
  handler(request, h) {
    if (!request.yar.get(JOURNEY_SESSION_KEY)?.packagingSubmissionId) {
      return h.redirect(REPORT_PACKAGING_DATA_PATH)
    }

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.checkYourAnswers')

    return h.view('report-packaging-data/check-your-answers', {
      htmlLang: locale,
      pageTitle: t('pageTitle'),
      heading: t('heading')
    })
  }
}
