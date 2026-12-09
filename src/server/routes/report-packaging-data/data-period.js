import Boom from '@hapi/boom'
import Joi from 'joi'

import { hasTranslation } from '#/server/common/helpers/i18n/translate.js'
import {
  createBackendApiService,
  WASTE_SUBMIT_REG_PACKAGING_API
} from '#/server/services/backend-api.service.js'

/** The shape of a data period code, for example `2026-H1`, `2025-H2` or `2025-P0`. */
export const dataPeriodCode = Joi.string().pattern(/^\d{4}-(H[12]|P\d)$/)

/**
 * Who the periods are asked for. The first thin slice of the journey is for a large producer
 * reporting for itself, and the session doesn't yet say what kind of organisation the user is in.
 * When it does, take this from the user: a compliance scheme is offered different periods.
 */
export const SUBMITTER = {
  submitterType: 'DirectProducer',
  producerSize: 'Large'
}

/**
 * PLACEHOLDER: the organisation every user reports for. The session doesn't yet say which
 * organisation the user is in; that will come from the accounts API after sign-in. Until then the
 * backend is told this one, so every user shares its packaging submissions.
 */
export const PLACEHOLDER_ORGANISATION_ID =
  '11111111-1111-4111-8111-111111111111'

/**
 * The producer user a backend call is made for: the signed-in user's id, from the B2C token, and
 * the organisation they report for.
 *
 * @param {import('@hapi/hapi').Request} request
 * @returns {{ userId: string, organisationId: string }}
 */
export function producerUser(request) {
  return {
    userId: request.yar.get('credentials').profile.sub,
    organisationId: PLACEHOLDER_ORGANISATION_ID
  }
}

/** The locale files' key for a data period's name, for example "January to June 2026 (H1)". */
export function dataPeriodTextKey(code) {
  return `reportPackagingData.periods.${code}`
}

/**
 * A route `pre` step for a page about one data period, named by `?period=`. It ends the request
 * with "Page not found" unless this user can report for the period now.
 *
 * The backend decides that: it returns the periods this submitter can see, and says whether each
 * is open. The text shown for a period comes from the locale files, never from the backend, so a
 * period with no text there isn't offered either.
 *
 * @param {import('@hapi/hapi').Request} request - its `query.period` already has a code's shape
 * @returns {Promise<{ id: string, textKey: string, submissionPeriod: string }>} as
 *   `request.pre.dataPeriod`. `submissionPeriod` is the backend's name for the submission period
 *   the data period is reported in: what its other calls take, and never shown to the user
 */
export async function requireOpenDataPeriod(request) {
  const code = request.query.period
  const textKey = dataPeriodTextKey(code)

  if (!hasTranslation(textKey)) {
    throw Boom.notFound('No text for this data period')
  }

  const tiles = await createBackendApiService(
    WASTE_SUBMIT_REG_PACKAGING_API
  ).packagingSubmissionPeriodTiles(SUBMITTER)

  const tile = tiles.find((candidate) =>
    candidate.dataPeriods?.some((dataPeriod) => dataPeriod.code === code)
  )

  if (!tile?.isOpen) {
    throw Boom.notFound('This data period is not open to this submitter')
  }

  return { id: code, textKey, submissionPeriod: tile.name }
}
