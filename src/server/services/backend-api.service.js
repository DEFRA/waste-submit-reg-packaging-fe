import { config } from '#/config/config.js'
import { ApiError } from './base/api-error.js'
import { BaseApiService } from './base/base-api.service.js'

export const WASTE_SUBMIT_REG_PACKAGING_API = {
  name: 'waste-submit-reg-packaging-api',
  configKey: 'wasteSubmitRegPackagingApi'
}

/**
 * A client for one of our backend APIs, authenticated with this frontend's API key for it.
 *
 * How to add a call, so every page handles the backend the same way:
 * - A method returns what the page needs. An expected "no" is a value: an empty list, or null
 *   for a backend 404 that means "not there yet". A page never looks at a status code.
 * - Anything unexpected is left to throw as an ApiError. Don't catch it in a handler: catchAll
 *   (src/server/common/helpers/errors.js) logs it once and shows the error page.
 */
/** The backend's code for refusing to start an upload while a file is already being uploaded. */
const UPLOAD_IN_PROGRESS = 'packaging.upload_in_progress'

/** The backend's code for refusing to start an upload for a submission that is with the regulator. */
const UPLOAD_NOT_ALLOWED = 'packaging.upload_not_allowed'

/** The backend's code for refusing a user who doesn't act for the submission's organisation. */
const NOT_YOUR_ORGANISATION = 'packaging.not_your_organisation'

const NOT_FOUND = 404
const CONFLICT = 409

/**
 * Whether the backend has no such packaging submission for the user: there is none with that id
 * (404), or it is another organisation's. The two are told apart nowhere, so a page can't be used
 * to find out which ids exist.
 *
 * @param {ApiError} error
 */
function isNoSuchSubmission(error) {
  return error.status === NOT_FOUND || error.errorCode === NOT_YOUR_ORGANISATION
}

/**
 * The headers that say which producer user a call is for. The backend checks the user acts for the
 * organisation the call is about.
 *
 * @param {{ userId: string, organisationId: string }} user
 */
function producerHeaders({ userId, organisationId }) {
  return {
    'X-User-Id': userId,
    'X-User-Type': 'Producer',
    'X-Organisation-Id': organisationId
  }
}

export function createBackendApiService(
  { name, configKey },
  options = config.get(configKey)
) {
  const api = new BaseApiService({ serviceName: name, ...options })

  return {
    /** The service name from the authenticated GET /describe endpoint. */
    async describe() {
      const body = await api.getJson('/describe')
      return body?.service
    },

    /**
     * The packaging submission periods a submitter can see now, as tiles, newest year first
     * (GET /submission-periods/packaging-tiles). A tile has the submission period's `id`, says
     * whether it is open, and lists the data collection periods this submitter reports in it. Use
     * its codes, dates and flags; the text for a period comes from the locale files.
     *
     * @param {{ submitterType: 'DirectProducer' | 'ComplianceScheme', producerSize?: 'Large' | 'Small' }} submitter
     * @returns {Promise<Array<{ id: number, isOpen: boolean, dataCollectionPeriods: Array<{ code: string }> }>>}
     */
    async packagingSubmissionPeriodTiles({ submitterType, producerSize }) {
      const query = new URLSearchParams({ submitterType })
      if (producerSize) {
        query.set('producerSize', producerSize)
      }

      const path = `/submission-periods/packaging-tiles?${query}`
      const body = await api.getJson(path)

      // The backend returns every list as { items: [...] }. Anything else is a backend this
      // frontend wasn't built for, which is better reported than treated as "no periods".
      if (!Array.isArray(body?.items)) {
        throw new ApiError(`${name} response from ${path} had no items`, {
          serviceName: name,
          path
        })
      }

      return body.items
    },

    /**
     * Starts a packaging file upload (POST /packaging/submissions/file-uploads). The first one
     * for an organisation and submission period creates the packaging submission.
     *
     * `callbackPath` is what the CDP uploader is given, after the backend's URL, to report the
     * scan result to. It holds a secret: don't log it or send it to the browser.
     *
     * The backend refuses while a file is already being uploaded for the submission. That is not
     * an error here: the answer is `{ uploadInProgress: true, packagingSubmissionId }`, with no
     * callback path, and the caller waits for that upload's result.
     *
     * It also refuses once the submission has gone to the regulator. The answer is then
     * `{ uploadNotAllowed: true, packagingSubmissionId }`, and the caller shows that submission.
     *
     * `abandonedFileId` is the `fileId` of an upload this service started and has given up on,
     * because it can't say whether a file was sent for it. If no file was recorded as sent for it,
     * the backend starts a new upload in its place, and ignores anything the uploader still reports
     * for the old one. Otherwise the backend takes no notice of it.
     *
     * @param {{ userId: string, organisationId: string }} user
     * @param {{ submissionPeriodId: number, abandonedFileId?: string }} upload - the submission period's id, as the tile gives it
     * @returns {Promise<{ packagingSubmissionId: string, fileId?: string, callbackPath?: string, uploadInProgress?: boolean, uploadNotAllowed?: boolean }>}
     */
    async startPackagingFileUpload(
      user,
      { submissionPeriodId, abandonedFileId }
    ) {
      const path = '/packaging/submissions/file-uploads'
      let body

      try {
        body = await api.postJson(
          path,
          {
            organisationId: user.organisationId,
            submissionPeriodId,
            abandonedFileId
          },
          { headers: producerHeaders(user) }
        )
      } catch (error) {
        const packagingSubmissionId = error.problem?.packagingSubmissionId

        if (error.errorCode === UPLOAD_IN_PROGRESS && packagingSubmissionId) {
          return { uploadInProgress: true, packagingSubmissionId }
        }
        if (error.errorCode === UPLOAD_NOT_ALLOWED && packagingSubmissionId) {
          return { uploadNotAllowed: true, packagingSubmissionId }
        }
        throw error
      }

      if (!body?.packagingSubmissionId || !body?.callbackPath) {
        throw new ApiError(
          `${name} response from ${path} had no submission or callback path`,
          { serviceName: name, path }
        )
      }

      return body
    },

    ...packagingSubmissionCalls(api)
  }
}

/**
 * The calls about a packaging submission that has been started.
 *
 * @param {BaseApiService} api
 */
function packagingSubmissionCalls(api) {
  return {
    /**
     * A packaging submission, with its status and what the producer does next
     * (GET /packaging/submissions/{id}). Route on `nextStep`; don't work the step out here.
     *
     * Null when the backend has no such submission for the user (see isNoSuchSubmission): the id
     * comes from a page's address, so anyone can type one.
     *
     * @param {{ userId: string, organisationId: string }} user
     * @param {string} packagingSubmissionId
     * @returns {Promise<{ nextStep: string | null, cycle: { latestFile: { status: string, rejectionCode: string | null } | null } } | null>}
     */
    async packagingSubmission(user, packagingSubmissionId) {
      try {
        return await api.getJson(
          `/packaging/submissions/${encodeURIComponent(packagingSubmissionId)}`,
          { headers: producerHeaders(user) }
        )
      } catch (error) {
        if (isNoSuchSubmission(error)) {
          return null
        }
        throw error
      }
    },

    /**
     * The packaging submission the user's organisation has for a submission period
     * (GET /packaging/submissions?organisationId=&submissionPeriodId=), as `packagingSubmission`
     * returns it. Null when nothing has been uploaded for the period yet (404): "not started".
     *
     * @param {{ userId: string, organisationId: string }} user
     * @param {number} submissionPeriodId - the submission period's id, as the tile gives it
     * @returns {Promise<{ id: string, status: string } | null>}
     */
    async findPackagingSubmission(user, submissionPeriodId) {
      const query = new URLSearchParams({
        organisationId: user.organisationId,
        submissionPeriodId
      })

      try {
        return await api.getJson(`/packaging/submissions?${query}`, {
          headers: producerHeaders(user)
        })
      } catch (error) {
        if (error.status === NOT_FOUND) {
          return null
        }
        throw error
      }
    },

    /**
     * Tells the backend the file has gone to the CDP uploader
     * (POST /packaging/submissions/{id}/file-sent), and returns the submission as
     * `packagingSubmission` does.
     *
     * From the first call the upload is in progress: no other can start, and the backend gives the
     * uploader a time limit to report the result, after which the file is `Failed`. Call it each
     * time the result is asked for: later calls only return the submission.
     *
     * `fileId` says which upload is meant: the one `startPackagingFileUpload` gave for it. The
     * backend records nothing for any file but the newest upload, so asking again about an earlier
     * file can't mark a newer upload as sent.
     *
     * @param {{ userId: string, organisationId: string }} user
     * @param {string} packagingSubmissionId
     * @param {string} fileId
     * @returns {Promise<{ nextStep: string | null, cycle: { latestFile: { status: string, rejectionCode: string | null } | null } }>}
     */
    recordPackagingFileSent(user, packagingSubmissionId, fileId) {
      return api.postJson(
        `/packaging/submissions/${encodeURIComponent(packagingSubmissionId)}/file-sent`,
        { fileId },
        { headers: producerHeaders(user) }
      )
    },

    /**
     * Submits the file the user checked to the regulator
     * (POST /packaging/submissions/{id}/submit), and returns the submission as
     * `packagingSubmission` does: its `status` is then `SubmittedToRegulator`. Follow the `id` in
     * the answer from then on.
     *
     * `fileId` is the file the user was shown. The backend refuses if that is no longer the latest
     * file, or if submitting is no longer the next step (someone else submitted, or uploaded
     * again). That is not an error here: the answer is null, and the caller reads the submission
     * again to see where it now stands. The same when the backend has no such submission for the
     * user (see isNoSuchSubmission): reading it again is what finds that out.
     *
     * @param {{ userId: string, organisationId: string }} user
     * @param {string} packagingSubmissionId
     * @param {string} fileId
     * @returns {Promise<{ id: string, status: string } | null>}
     */
    async submitPackagingSubmission(user, packagingSubmissionId, fileId) {
      try {
        return await api.postJson(
          `/packaging/submissions/${encodeURIComponent(packagingSubmissionId)}/submit`,
          { fileId },
          { headers: producerHeaders(user) }
        )
      } catch (error) {
        if (error.status === CONFLICT || isNoSuchSubmission(error)) {
          return null
        }
        throw error
      }
    },

    /**
     * A file the user uploaded, as it was uploaded
     * (GET /packaging/submissions/{id}/files/{fileId}/content): the response itself, for its body
     * to be passed on as a stream. A file can be large, so it is never read into memory here.
     * Null when the backend has no such file (404), or no such submission for the user (see
     * isNoSuchSubmission).
     *
     * @param {{ userId: string, organisationId: string }} user
     * @param {string} packagingSubmissionId
     * @param {string} fileId
     * @returns {Promise<Response | null>}
     */
    async packagingFileContent(user, packagingSubmissionId, fileId) {
      try {
        return await api.getStream(
          `/packaging/submissions/${encodeURIComponent(packagingSubmissionId)}/files/${encodeURIComponent(fileId)}/content`,
          { headers: producerHeaders(user) }
        )
      } catch (error) {
        if (isNoSuchSubmission(error)) {
          return null
        }
        throw error
      }
    }
  }
}
