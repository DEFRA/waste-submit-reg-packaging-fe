export const REPORT_PACKAGING_DATA_PATH = '/report-packaging-data'
export const REPORT_PACKAGING_DATA_START_PATH = `${REPORT_PACKAGING_DATA_PATH}/start`
export const REPORT_PACKAGING_DATA_UPLOAD_PATH = `${REPORT_PACKAGING_DATA_PATH}/packaging-report-upload`
export const REPORT_PACKAGING_DATA_CHECKING_FILE_PATH = `${REPORT_PACKAGING_DATA_PATH}/checking-packaging-data-file`
export const REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH = `${REPORT_PACKAGING_DATA_PATH}/check-your-answers`
export const REPORT_PACKAGING_DATA_ERROR_PATH = `${REPORT_PACKAGING_DATA_PATH}/check-packaging-data-error`
export const REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH = `${REPORT_PACKAGING_DATA_PATH}/uploaded-file`
export const REPORT_PACKAGING_DATA_SUBMITTED_PATH = `${REPORT_PACKAGING_DATA_PATH}/upload-success`

/** A page's path with its query parameters. One with no value is left out. */
export function pathWithQuery(path, parameters) {
  const query = new URLSearchParams(
    Object.entries(parameters).filter(([, value]) => value !== undefined)
  )

  return `${path}?${query}`
}

/** The "Check your upload" page's path, for a submission. */
export function checkYourAnswersPath(submission) {
  return pathWithQuery(REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH, {
    submission
  })
}

/** The "File cannot be uploaded" page's path, for a submission whose file has errors. */
export function packagingDataErrorPath(submission) {
  return pathWithQuery(REPORT_PACKAGING_DATA_ERROR_PATH, { submission })
}

/** The "Packaging report submitted" page's path, for a submission. */
export function submittedPath(submission) {
  return pathWithQuery(REPORT_PACKAGING_DATA_SUBMITTED_PATH, { submission })
}
