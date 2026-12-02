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
     * (GET /submission-periods/packaging-tiles). A tile says whether it is open, and lists the
     * data periods this submitter reports in it. Use its codes, dates and flags; the text for a
     * period comes from the locale files.
     *
     * @param {{ submitterType: 'DirectProducer' | 'ComplianceScheme', producerSize?: 'Large' | 'Small' }} submitter
     * @returns {Promise<Array<{ name: string, isOpen: boolean, dataPeriods: Array<{ code: string }> }>>}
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
    }
  }
}
