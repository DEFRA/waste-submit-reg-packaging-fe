import { config } from '#/config/config.js'
import { ApiError } from './base/api-error.js'
import { BaseApiService } from './base/base-api.service.js'

const SERVICE_NAME = 'waste-organisations'

const NOT_FOUND = 404

/**
 * A client for Waste Organisations, which says which organisation a reference number belongs to.
 *
 * PROVISIONAL: the real service has no lookup by reference number yet, so this calls the stub in
 * waste-submit-stubs, which takes no API key. The route and the field names may change when it does.
 *
 * It follows the same rules as the backend client (backend-api.service.js): an expected "no" is a
 * value, and anything unexpected is left to throw as an ApiError for catchAll.
 */
export function createWasteOrganisationsService(
  options = config.get('wasteOrganisationsApi')
) {
  const api = new BaseApiService({
    serviceName: SERVICE_NAME,
    authenticated: false,
    ...options
  })

  return {
    /**
     * The organisation with a Report Packaging Data reference number
     * (GET /organisations/{referenceNumber}), or null when there is none.
     *
     * @param {string} referenceNumber - 6 digits, as the sign-in token gives it
     * @returns {Promise<{ organisationId: string } | null>}
     */
    async organisationByReferenceNumber(referenceNumber) {
      const path = `/organisations/${encodeURIComponent(referenceNumber)}`
      let organisation

      try {
        organisation = await api.getJson(path)
      } catch (error) {
        if (error.status === NOT_FOUND) {
          return null
        }
        throw error
      }

      if (!organisation?.organisationId) {
        throw new ApiError(
          `${SERVICE_NAME} response from ${path} had no organisation id`,
          { serviceName: SERVICE_NAME, path }
        )
      }

      return organisation
    }
  }
}
