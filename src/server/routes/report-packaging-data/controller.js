import { randomUUID } from 'node:crypto'

import Boom from '@hapi/boom'

import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import {
  localeUrlFor,
  redirectWithLocale
} from '#/server/common/helpers/i18n/locale-url.js'
import {
  hasTranslation,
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
import { dataCollectionPeriods } from './data-collection-periods.js'
import {
  dataPeriodOf,
  dataPeriodTextKey,
  producerUser,
  submissionOrNotFound,
  SUBMITTER
} from './data-period.js'
import {
  checkYourAnswersPath,
  packagingDataErrorPath,
  pathWithQuery,
  REPORT_PACKAGING_DATA_CHECKING_FILE_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH,
  submittedPath
} from './paths.js'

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

/** The path of a page about one data period, which names it with `?period=`. */
function periodPath(path, periodId) {
  return `${path}?${new URLSearchParams({ period: periodId })}`
}

/** A link to one of this service's pages, in the request's language (see locale-url.js). */
function pageHref(request, path) {
  return localeUrlFor(request, withForwardedPrefix(request, path))
}

/** A link to a page about one data period. */
function periodHref(request, path, periodId) {
  return pageHref(request, periodPath(path, periodId))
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
 * The text for why a file was rejected, or failed validation. The uploader's codes and the
 * backend's have text in the locale files; a code that doesn't (a new one) gets the general "could
 * not be uploaded" text.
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
          // Keys built from the period's id: data-collection-periods.test.js checks each has text.
          months: translate(
            locale,
            `reportPackagingData.periodList.months.${period.id}`
          ),
          description: translate(locale, dataPeriodTextKey(period.id)),
          status: {
            text: translate(locale, `reportPackagingData.statuses.${textKey}`),
            classes: tagClasses
          },
          // Once it is with the regulator there is nothing to report: the link shows what was sent.
          action:
            submission?.status === 'SubmittedToRegulator'
              ? {
                  text: translate(locale, 'reportPackagingData.viewSubmission'),
                  href: pageHref(request, submittedPath(submission.id))
                }
              : {
                  text: translate(locale, 'reportPackagingData.reportNow'),
                  href: startHref(request, period)
                }
        }
      })
    )

    return h.view('report-packaging-data/index', {
      pageTitle: translate(locale, 'reportPackagingData.periodList.pageTitle'),
      heading: translate(locale, 'reportPackagingData.periodList.heading'),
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

    return h.view('report-packaging-data/start', {
      pageTitle: translate(locale, 'reportPackagingData.start.pageTitle'),
      heading: translate(locale, 'reportPackagingData.start.heading'),
      caption: translate(locale, period.textKey),
      showBreadcrumbs: true,
      breadcrumbs: [
        {
          text: translate(
            locale,
            'reportPackagingData.start.breadcrumbPackagingEpr'
          ),
          href: pageHref(request, REPORT_PACKAGING_DATA_PATH)
        },
        {
          text: translate(locale, 'reportPackagingData.start.heading')
        }
      ],
      beforeYouStart: translate(
        locale,
        'reportPackagingData.start.beforeYouStart'
      ),
      readTheGuidanceOn: translate(
        locale,
        'reportPackagingData.start.readTheGuidanceOn'
      ),
      guidanceLinks: [
        {
          text: translate(
            locale,
            'reportPackagingData.start.guidanceLinks.eprForPackaging'
          ),
          href: 'https://www.gov.uk/government/collections/extended-producer-responsibility-for-packaging'
        },
        {
          text: translate(
            locale,
            'reportPackagingData.start.guidanceLinks.buildACsvFile'
          ),
          href: 'https://www.gov.uk/guidance/prepare-your-packaging-data-file'
        },
        {
          text: translate(
            locale,
            'reportPackagingData.start.guidanceLinks.regulations'
          ),
          href: 'https://www.legislation.gov.uk/uksi/2024/1332/contents'
        }
      ],
      aiAssistant: {
        heading: translate(
          locale,
          'reportPackagingData.start.aiAssistant.heading'
        ),
        body1: translate(locale, 'reportPackagingData.start.aiAssistant.body1'),
        body2: translate(locale, 'reportPackagingData.start.aiAssistant.body2')
      },
      startNow: {
        text: translate(locale, 'reportPackagingData.start.startNow'),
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
      return redirectWithLocale(h, request, submittedPath(submission))
    }

    if (upload.uploadInProgress) {
      const newest = uploads[journey?.newestUpload]
      const sentByThisSession =
        newest?.sent && newest.packagingSubmissionId === submission

      // Named in the address only if this session sent its file, as after Back from its own
      // "checking" page. Otherwise the file being waited for is someone else's.
      return redirectWithLocale(
        h,
        request,
        checkingPath({
          submission,
          file: sentByThisSession ? newest.fileId : undefined,
          upload: sentByThisSession ? journey.newestUpload : undefined
        })
      )
    }

    const uploadReference = randomUUID()

    const { uploadId, uploadUrl } = await createCdpUploaderService().initiate({
      // The uploader sends the browser here once it has the file: in the user's language, or a
      // Welsh user would see the rest of the journey in English.
      redirect: pageHref(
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

    return uploadPageView(request, h, period, uploadUrl)
  }
}

/**
 * The upload page itself, once the upload has started: the form posts to the uploader's
 * `uploadUrl`. An error flashed by the "checking" page is shown once.
 */
function uploadPageView(request, h, period, uploadUrl) {
  const locale = getLocale(request)
  const [errorCode] = request.yar.flash(UPLOAD_ERROR_FLASH)
  const errorMessage = errorCode
    ? uploadErrorText(locale, errorCode)
    : undefined

  return h.view('report-packaging-data/packaging-report-upload', {
    pageTitle: errorMessage
      ? `${translate(locale, 'reportPackagingData.upload.errorPrefix')} ${translate(locale, 'reportPackagingData.upload.pageTitle')}`
      : translate(locale, 'reportPackagingData.upload.pageTitle'),
    // The page writes its own caption and heading, below the error summary.
    headingMode: 'none',
    heading: translate(locale, 'reportPackagingData.upload.heading'),
    caption: translate(locale, period.textKey),
    backLinkHref: startHref(request, period),
    formAction: uploadUrl,
    formEnctype: 'multipart/form-data',
    // The form goes to the uploader, which has no use for our CSRF token and would store it.
    omitCrumb: true,
    buttonText: translate(locale, 'reportPackagingData.upload.upload'),
    preventDoubleClick: true,
    fileMustBeIn: translate(locale, 'reportPackagingData.upload.fileMustBeIn'),
    csvFormat: {
      text: translate(locale, 'reportPackagingData.upload.csvFormat'),
      href: CSV_FORMAT_GUIDANCE_LINK
    },
    chooseFile: translate(locale, 'reportPackagingData.upload.chooseFile'),
    chooseFileButton: translate(
      locale,
      'reportPackagingData.upload.chooseFileButton'
    ),
    dropInstruction: translate(
      locale,
      'reportPackagingData.upload.dropInstruction'
    ),
    noFileChosen: translate(locale, 'reportPackagingData.upload.noFileChosen'),
    enteredDropZone: translate(
      locale,
      'reportPackagingData.upload.enteredDropZone'
    ),
    leftDropZone: translate(locale, 'reportPackagingData.upload.leftDropZone'),
    errorSummaryTitle: translate(
      locale,
      'reportPackagingData.upload.errorSummaryTitle'
    ),
    errorMessage
  })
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
 * organisation, whatever the address says. A submission the backend doesn't have for the user is
 * "Page not found".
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
 * When the file was stored but failed the backend's validation, the user is sent back to upload a
 * corrected one, told what was wrong with it.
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
    // redirect in one place (plugins/forwarded-prefix-redirects.js). redirectWithLocale keeps the
    // user's language.

    // Someone else's file: wait for it, then go back to the upload page with nothing to say.
    if (!fileId || !ownReference) {
      const { nextStep, submissionPeriodId } = await submissionOrNotFound(
        backend.packagingSubmission(user, packagingSubmissionId)
      )

      return nextStep === 'AwaitFileCheck'
        ? checkingFileView(request, h)
        : redirectWithLocale(
            h,
            request,
            await uploadPathFor(submissionPeriodId)
          )
    }

    // What the session that showed the upload form remembers of this upload. A session started
    // since (the user signed in again) remembers nothing of it.
    const journey = request.yar.get(JOURNEY_SESSION_KEY)
    const remembered = journey?.uploads?.[ownReference]

    if (!remembered) {
      const found = await submissionOrNotFound(
        backend.packagingSubmission(user, packagingSubmissionId)
      )

      // The backend has nothing for this upload, and this page can't say a file was sent for it.
      if (found.cycle?.latestFile?.id !== fileId) {
        request.yar.flash(ABANDONED_UPLOAD_FLASH, fileId)

        return uploadAgain(
          request,
          h,
          NO_FILE_SELECTED,
          found.submissionPeriodId
        )
      }

      return afterFileSent(request, h, found, {
        packagingSubmissionId,
        ownReference
      })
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

    // Asked before the backend is told a file was sent, because none was.
    if (await wasSentWithoutAFile(remembered)) {
      // The backend isn't told a file was sent. It is only asked which period the submission is for.
      const { submissionPeriodId } = await submissionOrNotFound(
        backend.packagingSubmission(user, packagingSubmissionId)
      )

      return uploadAgain(request, h, NO_FILE_SELECTED, submissionPeriodId)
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

    return afterFileSent(request, h, submission, {
      packagingSubmissionId,
      ownReference
    })
  }
}

/**
 * Whether the uploader says the form was sent without a file. Once the backend has been told a file
 * was sent the answer is known, so the reloads that follow ask only the backend: they don't need the
 * uploader to be there.
 */
async function wasSentWithoutAFile({ sent, uploadId }) {
  return !sent && createCdpUploaderService().wasSentWithoutAFile(uploadId)
}

/** Back to the upload page for the submission's period, told why (shown once, as a flash). */
async function uploadAgain(request, h, reason, submissionPeriodId) {
  const uploadPath = await uploadPathFor(submissionPeriodId)
  request.yar.flash(UPLOAD_ERROR_FLASH, reason)

  return redirectWithLocale(h, request, uploadPath)
}

/**
 * Where the backend says to go, for a file it has been told was sent or has a result for.
 *
 * @param {{ packagingSubmissionId: string, ownReference: string }} page - what the checking page's
 *   address names: the submission, and the upload it is about (its `upload`)
 */
function afterFileSent(
  request,
  h,
  submission,
  { packagingSubmissionId, ownReference }
) {
  if (submission.nextStep === 'AwaitFileCheck') {
    return checkingFileView(request, h)
  }

  const errorCode = whyUploadAgain(submission, ownReference)

  return errorCode
    ? uploadAgain(request, h, errorCode, submission.submissionPeriodId)
    : redirectWithLocale(
        h,
        request,
        submission.nextStep === 'FixErrors'
          ? packagingDataErrorPath(packagingSubmissionId)
          : checkYourAnswersPath(packagingSubmissionId)
      )
}

/**
 * Once the backend has a file's result: why the user must upload again, as the error to show on the
 * upload page, or undefined when the file is theirs, was stored, and either passed validation or
 * has errors in its rows.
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

  // The file was stored, but failed the backend's validation as a whole (its columns, or no rows),
  // which gives a code for why. A file whose rows have errors has no code: the user doesn't upload
  // again from here, but is shown the page that says the file has errors.
  if (submission.nextStep === 'FixErrors') {
    return latestFile?.rejectionCode ?? undefined
  }

  return undefined
}

/** The "checking" page itself: a spinner, and a meta refresh that asks again. */
function checkingFileView(request, h) {
  const locale = getLocale(request)

  return h.view('report-packaging-data/checking-packaging-data-file', {
    pageTitle: translate(locale, 'reportPackagingData.checkingFile.pageTitle'),
    heading: translate(locale, 'reportPackagingData.checkingFile.heading'),
    takesAFewSeconds: translate(
      locale,
      'reportPackagingData.checkingFile.takesAFewSeconds'
    ),
    doNotClose: translate(
      locale,
      'reportPackagingData.checkingFile.doNotClose'
    ),
    loading: translate(locale, 'reportPackagingData.checkingFile.loading'),
    refreshSeconds: CHECKING_FILE_REFRESH_SECONDS
  })
}
