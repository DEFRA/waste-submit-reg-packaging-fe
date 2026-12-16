import Boom from '@hapi/boom'
import Joi from 'joi'

/**
 * The schema for a page's query string, for a route's `options.validate.query`.
 *
 * Other keys are allowed, so `lang` and tracking parameters added by other sites don't break the
 * page. Name only the keys the page reads.
 *
 * @param {Record<string, import('joi').Schema>} keys
 */
export function pageQuery(keys) {
  return Joi.object(keys).unknown(true)
}

/**
 * What happens when a request fails a route's validation. It is the server's default, so a route
 * only declares its schema.
 *
 * A URL with a missing or malformed query or path parameter is not a page that exists, so the
 * user gets "Page not found". A form payload keeps hapi's default (400): a form page shows its own
 * errors beside the fields.
 */
export function pageParameterFailAction(_request, _h, error) {
  const source = error?.output?.payload?.validation?.source

  if (source === 'query' || source === 'params') {
    throw Boom.notFound()
  }

  throw error
}
