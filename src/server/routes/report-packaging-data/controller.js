import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'

import Boom from '@hapi/boom'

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
import {
  dataPeriodOf,
  dataPeriodTextKey,
  producerUser,
  SUBMITTER
} from './data-period.js'
import {
  REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
  REPORT_PACKAGING_DATA_CHECKING_FILE_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_SUBMITTED_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH,
  REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH
} from './paths.js'

const PAGE_HEADING = 'Report packaging data'

/**
 * The session key holding what this session knows about the uploads it started. The journey itself
 * is not kept here: each page's address names the period, the submission and the file it is about,
 * so a page still works after the session has ended and the user has signed in again.
 */
export const JOURNEY_SESSION_KEY = 'reportPackagingData'

/** Where the upload page's "CSV format" link goes. */
export const CSV_FORMAT_GUIDANCE_LINK =
  'https://www.gov.uk/guidance/report-packaging-data-create-your-reporting-file'

/**
 * The file types the CDP uploader is told to accept, by the type the browser sends. A browser takes
 * the type from the file's `.csv` extension, as the machine has it registered, so a CSV file comes
 * as any of these:
 *
 * - `text/csv`: the browser's own answer, and what Mac and Linux give;
 * - `application/vnd.ms-excel`: Windows with Excel installed;
 * - `text/plain`, `application/csv`, `text/x-csv`: Windows where another program has claimed
 *   `.csv`;
 * - `application/octet-stream`: the browser couldn't say.
 *
 * The last and `text/plain` are the types of many other files too, so the backend also refuses a
 * file whose name doesn't end in `.csv`, with the uploader's own `FILE_INVALID_TYPE`.
 */
export const PACKAGING_FILE_MIME_TYPES = [
  'text/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/csv',
  'text/x-csv',
  'application/octet-stream'
]

/** The largest packaging file accepted, in bytes: 256MB, as the existing EPR service allows. */
export const PACKAGING_FILE_MAX_BYTES = 268435456

/** How often the "checking your file" page asks again, in seconds. */
export const CHECKING_FILE_REFRESH_SECONDS = 3

/**
 * How many of a session's uploads are remembered. Each showing of the upload page is one, so a page
 * reloaded many times doesn't grow the session without limit. An upload older than these is treated
 * as one this session didn't make.
 */
const REMEMBERED_UPLOADS = 10

/** The session flash holding why the last file was rejected, for the upload page to show once. */
const UPLOAD_ERROR_FLASH = 'reportPackagingDataUploadError'

/**
 * The session flash holding the backend's file for an upload this service has given up on, for the
 * upload page to tell the backend once, when it starts the next upload.
 */
const ABANDONED_UPLOAD_FLASH = 'reportPackagingDataAbandonedUpload'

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

/** A page's path with its query parameters. One with no value is left out. */
function pathWithQuery(path, parameters) {
  const query = new URLSearchParams(
    Object.entries(parameters).filter(([, value]) => value !== undefined)
  )

  return `${path}?${query}`
}

/**
 * The "checking your file" page's path, for a submission. `file` and `upload` name the upload the
 * page waits for: the backend's file and the upload page's reference. Without them the page waits
 * for a file somebody else sent.
 *
 * @param {{ submission: string, file?: string, upload?: string }} parameters
 */
function checkingPath({ submission, file, upload }) {
  return pathWithQuery(REPORT_PACKAGING_DATA_CHECKING_FILE_PATH, {
    submission,
    file,
    upload
  })
}

/** The "Check your upload" page's path, for a submission. */
function checkYourAnswersPath(submission) {
  return pathWithQuery(REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH, {
    submission
  })
}

/**
 * The upload page's path for the data period a submission is for. The backend is asked which that
 * is (the tiles), so only call this when sending the user there.
 *
 * @param {number} submissionPeriodId - the backend's id for the submission's period
 */
async function uploadPathFor(submissionPeriodId) {
  return periodPath(
    REPORT_PACKAGING_DATA_UPLOAD_PATH,
    await dataPeriodOf(submissionPeriodId)
  )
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
  async handler(request, h) {
    const locale = getLocale(request)
    const backend = createBackendApiService(WASTE_SUBMIT_REG_PACKAGING_API)
    const tiles = await backend.packagingSubmissionPeriodTiles(SUBMITTER)

    const periods = await Promise.all(
      dataCollectionPeriods.map(async (period) => {
        const submission = await submissionFor(request, backend, tiles, period)
        const { textKey, tagClasses } =
          PERIOD_STATUSES[submission?.status] ?? PERIOD_STATUSES.NotStarted

        return {
          ...period,
          description: describeDataCollectionPeriod(period),
          status: {
            text: translate(locale, `reportPackagingData.statuses.${textKey}`),
            classes: tagClasses
          },
          // Once it is with the regulator there is nothing to report: the link shows what was sent.
          action:
            submission?.status === 'SubmittedToRegulator'
              ? {
                  text: translate(locale, 'reportPackagingData.viewSubmission'),
                  href: withForwardedPrefix(
                    request,
                    submittedPath(submission.id)
                  )
                }
              : {
                  text: translate(locale, 'reportPackagingData.reportNow'),
                  href: startHref(request, period)
                }
        }
      })
    )

    return h.view('report-packaging-data/index', {
      pageTitle: PAGE_HEADING,
      heading: PAGE_HEADING,
      periods
    })
  }
}

/**
 * What the list of periods shows for a submission's status, as the backend names it: the locale
 * files' key for the text, and the tag's colour. A period with no submission is "not started".
 */
const PERIOD_STATUSES = {
  NotStarted: { textKey: 'notStarted', tagClasses: '' },
  InProgress: { textKey: 'inProgress', tagClasses: 'govuk-tag--light-blue' },
  SubmittedToRegulator: {
    textKey: 'submitted',
    tagClasses: 'govuk-tag--green'
  },
  AcceptedByRegulator: { textKey: 'accepted', tagClasses: 'govuk-tag--green' },
  RejectedByRegulator: { textKey: 'rejected', tagClasses: 'govuk-tag--red' }
}

/**
 * The submission the user's organisation has for a data period, or null when it hasn't started one.
 * The backend keys a submission by its submission period, which the tiles give for the data period.
 * A period the backend doesn't offer this submitter has no submission.
 */
async function submissionFor(request, backend, tiles, period) {
  const tile = tiles.find((candidate) =>
    candidate.dataCollectionPeriods?.some(
      (dataPeriod) => dataPeriod.code === period.id
    )
  )

  return tile
    ? backend.findPackagingSubmission(producerUser(request), tile.id)
    : null
}

/**
 * The journey's start page: guidance to read before reporting packaging data for the chosen
 * period. The page can be shown in Welsh.
 *
 * The route has already checked the period (`requireOpenDataPeriod`, in index.js): a request only
 * gets here for a period this user can report for now.
 */
export const reportPackagingDataStartController = {
  handler(request, h) {
    const period = request.pre.dataPeriod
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
 * The "checking" page's address names what it is about: the submission, the backend's file and that
 * reference. So it can ask about exactly that upload in any tab.
 *
 * The session remembers each upload it started, by its reference, for two things an address can't
 * carry. One is the uploader's own id for the upload, which is only known after the uploader has
 * been given that address: it is how the "checking" page asks whether the form held a file. The
 * other is whether this session sent the file.
 *
 * The "checking" page sends the user back here when their session ended before they sent the form
 * (see there). It leaves the backend's file for that upload in the session, once, and this page
 * passes it on as abandoned: the backend then starts a new upload in place of that one, so nothing
 * the uploader still reports for the old one can be taken for the new one's result.
 *
 * The route has already checked the period (`requireOpenDataPeriod`, in index.js).
 */
export const reportPackagingDataUploadController = {
  async handler(request, h) {
    const period = request.pre.dataPeriod

    const [abandonedFileId] = request.yar.flash(ABANDONED_UPLOAD_FLASH)

    const upload = await createBackendApiService(
      WASTE_SUBMIT_REG_PACKAGING_API
    ).startPackagingFileUpload(producerUser(request), {
      submissionPeriodId: period.submissionPeriodId,
      abandonedFileId
    })

    const submission = upload.packagingSubmissionId
    const journey = request.yar.get(JOURNEY_SESSION_KEY)
    const uploads = journey?.uploads ?? {}

    // The period's submission is with the regulator: there is nothing to upload until they decide.
    if (upload.uploadNotAllowed) {
      return h.redirect(submittedPath(submission))
    }

    if (upload.uploadInProgress) {
      const newest = uploads[journey?.newestUpload]
      const sentByThisSession =
        newest?.sent && newest.packagingSubmissionId === submission

      // Named in the address only if this session sent its file, as after Back from its own
      // "checking" page. Otherwise the file being waited for is someone else's.
      return h.redirect(
        checkingPath({
          submission,
          file: sentByThisSession ? newest.fileId : undefined,
          upload: sentByThisSession ? journey.newestUpload : undefined
        })
      )
    }

    const uploadReference = randomUUID()

    const { uploadId, uploadUrl } = await createCdpUploaderService().initiate({
      redirect: withForwardedPrefix(
        request,
        checkingPath({
          submission,
          file: upload.fileId,
          upload: uploadReference
        })
      ),
      callback: callbackUrl(upload.callbackPath),
      metadata: { uploadReference },
      mimeTypes: PACKAGING_FILE_MIME_TYPES,
      maxFileSize: PACKAGING_FILE_MAX_BYTES
    })

    request.yar.set(JOURNEY_SESSION_KEY, {
      uploads: Object.fromEntries(
        [
          ...Object.entries(uploads),
          [
            uploadReference,
            {
              packagingSubmissionId: submission,
              fileId: upload.fileId,
              uploadId
            }
          ]
        ].slice(-REMEMBERED_UPLOADS)
      ),
      newestUpload: uploadReference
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
      chooseFileButton: t('chooseFileButton'),
      dropInstruction: t('dropInstruction'),
      noFileChosen: t('noFileChosen'),
      enteredDropZone: t('enteredDropZone'),
      leftDropZone: t('leftDropZone'),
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
 * The page's address names what it is about: the submission, and the upload it is waiting for
 * (`file`, the backend's file, and `upload`, the reference the upload page made). A session that
 * remembers the upload expects the submission and file it started it with: any other is "Page not
 * found". Which data period
 * the submission is for is asked of the backend, and only when the user is sent back to the upload
 * page, not each time the page reloads. The backend checks the user acts for the submission's
 * organisation, whatever the address says.
 *
 * The uploader sent the browser here, so the file has been sent. The page tells the backend
 * so each time it asks, naming that upload's file. From the first time, the backend lets no other
 * upload start, and gives the uploader a time limit to report the result. Past the limit the
 * backend marks the file Failed, and the user is sent back to upload again, told the file could not
 * be uploaded. This page keeps no clock of its own.
 *
 * Because the file is named, the address can be opened again at any time (Back, a reload, a tab
 * left open) without touching an upload started since: the backend records nothing for any file
 * but its newest upload.
 *
 * When the backend has kept the file of another upload, this one's file was not uploaded, and the
 * user is sent back to upload again, told so. A backend that names no upload is believed.
 *
 * One case the backend never hears about: the form sent without a file. The uploader says so when
 * asked about that upload, and the user is sent back to choose one. The backend isn't told a file
 * was sent.
 *
 * The uploader takes the form whether or not the user is still signed in. A user whose session
 * ended before they sent it is signed in again on their way here, in a session that remembers
 * nothing of the upload: not the uploader's id for it, so the page can't ask whether the form held a
 * file. It doesn't tell the backend a file was sent. It asks the backend what it has:
 * - The upload's file is the submission's latest file: it was recorded as sent before the session
 *   ended, or the uploader has already reported it. The page carries on from there.
 * - Otherwise the upload is given up. The user is sent back to the upload page to choose their file
 *   again, told to select one, and the upload page tells the backend the upload is abandoned.
 *
 * With no `file` and `upload`, the page is waiting for a file it didn't send (the upload page sends
 * the user here while another upload is in progress). It only reads the submission, and when the
 * wait is over it goes back to the upload page with nothing to say: the result of someone else's
 * file is not this user's to be told.
 */
export const reportPackagingDataCheckingFileController = {
  async handler(request, h) {
    const {
      submission: packagingSubmissionId,
      file: fileId,
      upload: ownReference
    } = request.query

    const backend = createBackendApiService(WASTE_SUBMIT_REG_PACKAGING_API)
    const user = producerUser(request)

    // A redirect is given this service's own path: the forwarded prefix is added for every
    // redirect in one place (plugins/forwarded-prefix-redirects.js).

    // Someone else's file: wait for it, then go back to the upload page with nothing to say.
    if (!fileId || !ownReference) {
      const { nextStep, submissionPeriodId } =
        await backend.packagingSubmission(user, packagingSubmissionId)

      return nextStep === 'AwaitFileCheck'
        ? checkingFileView(request, h)
        : h.redirect(await uploadPathFor(submissionPeriodId))
    }

    const uploadAgain = async (reason, submissionPeriodId) => {
      const uploadPath = await uploadPathFor(submissionPeriodId)
      request.yar.flash(UPLOAD_ERROR_FLASH, reason)

      return h.redirect(uploadPath)
    }

    // Where the backend says to go, for a file it has been told was sent or has a result for.
    const afterFileSent = (submission) => {
      if (submission.nextStep === 'AwaitFileCheck') {
        return checkingFileView(request, h)
      }

      const errorCode = whyUploadAgain(submission, ownReference)

      return errorCode
        ? uploadAgain(errorCode, submission.submissionPeriodId)
        : h.redirect(checkYourAnswersPath(packagingSubmissionId))
    }

    // What the session that showed the upload form remembers of this upload. A session started
    // since (the user signed in again) remembers nothing of it.
    const journey = request.yar.get(JOURNEY_SESSION_KEY)
    const remembered = journey?.uploads?.[ownReference]

    if (!remembered) {
      const submission = await backend.packagingSubmission(
        user,
        packagingSubmissionId
      )

      // The backend has nothing for this upload, and this page can't say a file was sent for it.
      if (submission.cycle?.latestFile?.id !== fileId) {
        request.yar.flash(ABANDONED_UPLOAD_FLASH, fileId)

        return uploadAgain(NO_FILE_SELECTED, submission.submissionPeriodId)
      }

      return afterFileSent(submission)
    }

    // The address is the one the upload page gave the uploader for this upload, or it is not a page
    // that exists. Otherwise the uploader would be asked about one upload, and the backend told
    // that the file of another had been sent.
    if (
      remembered.fileId !== fileId ||
      remembered.packagingSubmissionId !== packagingSubmissionId
    ) {
      throw Boom.notFound("The address does not match this session's upload")
    }

    // Asked before the backend is told a file was sent, because none was. Once it has been told,
    // the answer is known, so the reloads that follow ask only the backend: they don't need the
    // uploader to be there.
    if (
      !remembered.sent &&
      (await createCdpUploaderService().wasSentWithoutAFile(
        remembered.uploadId
      ))
    ) {
      // The backend isn't told a file was sent. It is only asked which period the submission is for.
      const { submissionPeriodId } = await backend.packagingSubmission(
        user,
        packagingSubmissionId
      )

      return uploadAgain(NO_FILE_SELECTED, submissionPeriodId)
    }

    const submission = await backend.recordPackagingFileSent(
      user,
      packagingSubmissionId,
      fileId
    )

    if (!remembered.sent) {
      request.yar.set(JOURNEY_SESSION_KEY, {
        ...journey,
        uploads: {
          ...journey.uploads,
          [ownReference]: { ...remembered, sent: true }
        }
      })
    }

    return afterFileSent(submission)
  }
}

/**
 * Once the backend has a file's result: why the user must upload again, as the error to show on the
 * upload page, or undefined when the file is theirs and was stored.
 */
function whyUploadAgain(submission, ownReference) {
  const latestFile = submission.cycle?.latestFile

  // The result is for another upload than this page's: this one's file was sent second and was not
  // kept.
  const keptUpload = latestFile?.uploadReference

  if (keptUpload && keptUpload !== ownReference) {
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
 * A date and time as GOV.UK writes them, in UK time: "13 November 2026, 11:34am".
 *
 * @param {string} locale
 * @param {string} [isoDateTime]
 */
function dateAndTimeText(locale, isoDateTime) {
  if (!isoDateTime) {
    return ''
  }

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
      .formatToParts(new Date(isoDateTime))
      .map(({ type, value }) => [type, value])
  )

  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute}${parts.dayPeriod.toLowerCase()}`
}

/** The name and value of the "Check your upload" page's confirmation checkbox. */
const CONFIRMATION_FIELD = 'packaging-data-confirmation'
const CONFIRMED = 'confirmed'

/**
 * Shows "Check your upload" for a submission the backend says is ready to submit. One that has
 * already gone to the regulator goes to its "submitted" page, and any other back to choose a
 * period.
 *
 * @param {object} [options]
 * @param {boolean} [options.notConfirmed] - the form was sent without the confirmation ticked
 */
async function checkYourAnswersView(request, h, { notConfirmed = false } = {}) {
  const { submission: packagingSubmissionId } = request.query

  const backend = createBackendApiService(WASTE_SUBMIT_REG_PACKAGING_API)
  const { status, nextStep, cycle, submissionPeriodId } =
    await backend.packagingSubmission(
      producerUser(request),
      packagingSubmissionId
    )

  if (status === SUBMITTED_TO_REGULATOR) {
    return h.redirect(submittedPath(packagingSubmissionId))
  }

  if (nextStep !== 'SubmitToRegulator') {
    return h.redirect(REPORT_PACKAGING_DATA_PATH)
  }

  const period = await dataPeriodOf(submissionPeriodId)

  const locale = getLocale(request)
  const t = pageI18n(locale, 'reportPackagingData.checkYourAnswers')
  const file = cycle.latestFile
  const errorMessage = notConfirmed ? t('errors.notConfirmed') : undefined

  return h.view('report-packaging-data/check-your-answers', {
    htmlLang: locale,
    pageTitle: errorMessage
      ? `${t('errorPrefix')} ${t('pageTitle')}`
      : t('pageTitle'),
    heading: t('heading'),
    formAction: withForwardedPrefix(
      request,
      checkYourAnswersPath(packagingSubmissionId)
    ),
    // The file the user is shown, sent back with the form: the backend refuses to submit if a
    // newer one has been uploaded since.
    fileId: file.id,
    reportPeriod: {
      label: t('reportPeriod'),
      text: translate(locale, dataPeriodTextKey(period))
    },
    uploadedFile: {
      label: t('uploadedFile'),
      name: file.fileName,
      href: withForwardedPrefix(
        request,
        pathWithQuery(REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH, {
          submission: packagingSubmissionId,
          file: file.id
        })
      )
    },
    warnings: {
      label: t('warnings'),
      text: String(file.warningCount ?? 0)
    },
    uploadedAt: {
      label: t('uploadedAt'),
      text: dateAndTimeText(locale, file.sentAt)
    },
    enforcementWarning: t('enforcementWarning'),
    warningFallback: t('warningFallback'),
    confirmationField: CONFIRMATION_FIELD,
    confirmedValue: CONFIRMED,
    confirmAccurate: t('confirmAccurate'),
    submit: t('submit'),
    errorSummaryTitle: t('errorSummaryTitle'),
    errorMessage
  })
}

/** The backend's status for a submission that is with the regulator. */
const SUBMITTED_TO_REGULATOR = 'SubmittedToRegulator'

function submittedPath(submission) {
  return pathWithQuery(REPORT_PACKAGING_DATA_SUBMITTED_PATH, { submission })
}

/**
 * "Check your upload": what was uploaded, for the user to check before they submit it. Its address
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
 * "Submit packaging data" on "Check your upload". The user has to tick the confirmation: without it
 * the page is shown again with an error. With it, the backend is asked to submit the file the user
 * was shown, and the user goes to the "submitted" page.
 *
 * The backend refuses when the file is no longer the latest, or submitting is no longer the next
 * step (another user uploaded or submitted, or this form was sent twice). The user is then sent to
 * "Check your upload" again, which reads the submission afresh and shows where it now stands.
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

    return h.redirect(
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
 * names the submission. One that hasn't been submitted sends the user back to choose a period.
 *
 * The demo's "We have sent you a confirmation email" is left out: no email is sent yet.
 */
export const reportPackagingDataSubmittedController = {
  async handler(request, h) {
    const { submission: packagingSubmissionId } = request.query

    const { status, submissionPeriodId } = await createBackendApiService(
      WASTE_SUBMIT_REG_PACKAGING_API
    ).packagingSubmission(producerUser(request), packagingSubmissionId)

    if (status !== SUBMITTED_TO_REGULATOR) {
      return h.redirect(REPORT_PACKAGING_DATA_PATH)
    }

    const period = await dataPeriodOf(submissionPeriodId)

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.submitted')

    return h.view('report-packaging-data/upload-success', {
      htmlLang: locale,
      pageTitle: t('pageTitle'),
      // The panel is the page's heading, so there is no trail above it.
      showBreadcrumbs: false,
      panelTitle: t('pageTitle'),
      period: translate(locale, dataPeriodTextKey(period)),
      whatHappensNext: t('whatHappensNext'),
      sentToRegulator: t('sentToRegulator'),
      viewStatus: t('viewStatus'),
      viewStatusLink: t('viewStatusLink'),
      mustApprove: t('mustApprove'),
      returnHome: t('returnHome'),
      homeHref: withForwardedPrefix(request, REPORT_PACKAGING_DATA_PATH)
    })
  }
}
