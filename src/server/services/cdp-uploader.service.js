import { config } from '#/config/config.js'
import { ApiError } from './base/api-error.js'
import { BaseApiService } from './base/base-api.service.js'

const SERVICE_NAME = 'cdp-uploader'

/**
 * A client for the CDP uploader, the platform service that takes a user's file, scans it for
 * viruses and puts a clean one in our S3 bucket
 * (https://portal.cdp-int.defra.cloud/documentation/how-to/file-upload.md).
 *
 * It follows the same rules as the backend client (backend-api.service.js): a method returns what
 * the page needs, and anything unexpected is left to throw as an ApiError for catchAll.
 */
export function createCdpUploaderService(options = config.get('cdpUploader')) {
  const { url, bucket, ...rest } = options

  if (!bucket?.trim()) {
    throw new Error(`${SERVICE_NAME} is not configured (missing bucket)`)
  }

  const api = new BaseApiService({
    serviceName: SERVICE_NAME,
    baseUrl: url,
    authenticated: false,
    ...rest
  })

  return {
    /**
     * Starts an upload (POST /initiate). The page's form then posts the file straight to
     * `uploadUrl`; the uploader sends the browser on to `redirect`, and reports the result of the
     * scan to `callback`.
     *
     * @param {object} upload
     * @param {string} upload.redirect - where the uploader sends the browser once it has the file
     * @param {string} upload.callback - the backend URL the uploader reports the scan result to
     * @param {Record<string, string>} [upload.metadata] - sent back to `callback` with the result, as it is
     * @param {string[]} upload.mimeTypes - the file types it accepts
     * @param {number} upload.maxFileSize - in bytes
     * @returns {Promise<{ uploadId: string, uploadUrl: string }>} `uploadUrl` is a path on this
     *   service's own host in CDP, and a full URL to the uploader when run locally
     */
    async initiate({ redirect, callback, metadata, mimeTypes, maxFileSize }) {
      const path = '/initiate'
      const body = await api.postJson(path, {
        redirect,
        callback,
        metadata,
        s3Bucket: bucket,
        mimeTypes,
        maxFileSize
      })

      if (!body?.uploadId || !body?.uploadUrl) {
        throw new ApiError(
          `${SERVICE_NAME} response from ${path} had no upload URL`,
          { serviceName: SERVICE_NAME, path }
        )
      }

      return { uploadId: body.uploadId, uploadUrl: body.uploadUrl }
    },

    /**
     * Whether the form was sent to the uploader without a file (GET /status/{uploadId}).
     *
     * The uploader tells the backend about every file it is given. Given none, it tells nobody:
     * it only marks the upload as ready, with no file in it. Without this check the user would
     * wait for a result that never comes.
     *
     * @param {string} uploadId
     * @returns {Promise<boolean>} true once the upload has been received and held no file
     */
    async wasSentWithoutAFile(uploadId) {
      const body = await api.getJson(`/status/${encodeURIComponent(uploadId)}`)

      return body?.uploadStatus === 'ready' && !body.form?.file
    }
  }
}
