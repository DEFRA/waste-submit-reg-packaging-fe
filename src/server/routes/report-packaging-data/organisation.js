import Boom from '@hapi/boom'

import { createWasteOrganisationsService } from '#/server/services/waste-organisations.service.js'

const ONE_MINUTE_MS = 60_000

/**
 * Adds the organisation lookup to the server, as `server.methods.organisationByReferenceNumber`.
 * Each instance keeps an organisation for a minute, so a page doesn't ask on every request. "No
 * such organisation" isn't kept, nor is a failed lookup.
 *
 * @param {import('@hapi/hapi').Server} server
 */
export function registerOrganisationLookup(server) {
  server.method(
    'organisationByReferenceNumber',
    (referenceNumber) =>
      createWasteOrganisationsService().organisationByReferenceNumber(
        referenceNumber
      ),
    // The lookup has its own time limit (backendApiTimeoutMs).
    { cache: { expiresIn: ONE_MINUTE_MS, generateTimeout: false } }
  )
}

/**
 * The reference numbers in the ID token's `orgIds` claim: the 6-digit numbers of the user's
 * organisations, separated by commas. B2C leaves the claim out, or empty, for a user with none.
 *
 * @param {string} [orgIds]
 * @returns {string[]}
 */
function referenceNumbersIn(orgIds) {
  const referenceNumbers = String(orgIds ?? '')
    .split(',')
    .map((referenceNumber) => referenceNumber.trim())
    .filter(Boolean)

  return [...new Set(referenceNumbers)]
}

/**
 * A route `pre` step for every page of the journey: the organisation the signed-in user acts for,
 * looked up by the reference number in their ID token. It runs before anything is asked of the
 * packaging API, and `producerUser` (data-period.js) sends the organisation's id with each call.
 *
 * It ends the request with the "Forbidden" error page when the token has no reference number, or no
 * organisation has it. So it does when the token has more than one: there is no page to choose one
 * on yet, and guessing could submit packaging data for the wrong organisation.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {Promise<{ organisationId: string }>} as `request.pre.organisation`
 */
export async function requireOrganisation(request) {
  const { orgIds } = request.yar.get('credentials').profile
  const referenceNumbers = referenceNumbersIn(orgIds)

  if (referenceNumbers.length !== 1) {
    request.logger.warn(
      `The sign-in token has ${referenceNumbers.length} organisation reference numbers, not one`
    )
    throw Boom.forbidden('Not one organisation in the sign-in token')
  }

  const organisation =
    await request.server.methods.organisationByReferenceNumber(
      referenceNumbers[0]
    )

  if (!organisation) {
    request.logger.warn(
      "No organisation has the sign-in token's reference number"
    )
    throw Boom.forbidden('No such organisation')
  }

  return organisation
}
