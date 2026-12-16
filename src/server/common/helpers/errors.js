import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { ApiError } from '#/server/services/base/api-error.js'
import { statusCodes } from '../constants/status-codes.js'

function statusCodeMessage(locale, statusCode) {
  switch (statusCode) {
    case statusCodes.notFound:
      return translate(locale, 'errors.pageNotFound')
    case statusCodes.forbidden:
      return translate(locale, 'errors.forbidden')
    case statusCodes.unauthorized:
      return translate(locale, 'errors.unauthorized')
    case statusCodes.badRequest:
      return translate(locale, 'errors.badRequest')
    case statusCodes.serviceUnavailable:
      return translate(locale, 'errors.serviceUnavailable')
    default:
      return translate(locale, 'errors.somethingWentWrong')
  }
}

/**
 * A failed backend call that no handler caught. The backend being unreachable, timing out or
 * failing (5xx) is a fault outside this service that may clear: 503. Anything else is ours to
 * fix, such as a wrong API key, a wrong URL or a response we can't read: 500.
 */
function apiErrorStatusCode(error) {
  const unreachable = error.status === undefined && error.cause !== undefined
  const backendFailed = error.status >= statusCodes.internalServerError

  return unreachable || backendFailed
    ? statusCodes.serviceUnavailable
    : statusCodes.internalServerError
}

/** Logged once, here. An ApiError never carries request headers, so the API key can't appear. */
function logApiError(logger, error) {
  const { cause } = error

  logger.error(
    {
      error: {
        message: cause?.message
          ? `${error.message}: ${cause.message}`
          : error.message,
        type: cause?.name ?? error.name,
        code:
          error.errorCode ?? error.status ?? cause?.code ?? cause?.cause?.code
      }
    },
    `Backend ${error.serviceName} request to ${error.path} failed`
  )
}

/**
 * A URL that matches no route is answered by hapi's built-in not-found route, which reads no
 * cookies and gets no anti-CSRF token. Read them here, so its error page knows the user's cookie
 * choice and its cookie banner can be submitted, as on any other page.
 */
async function readCookiesOnUnmatchedRoute(request, h) {
  if (request.state !== null) {
    return
  }

  try {
    const { states } = await request.server.states.parse(
      request.headers.cookie ?? ''
    )
    request.state = states
  } catch {
    request.state = {}
  }

  request.plugins.crumb ??= request.state.crumb
  request.server.plugins.crumb.generate(request, h)
}

export async function catchAll(request, h) {
  const { response } = request

  if (!('isBoom' in response)) {
    return h.continue
  }

  await readCookiesOnUnmatchedRoute(request, h)

  const isApiError = response instanceof ApiError
  const statusCode = isApiError
    ? apiErrorStatusCode(response)
    : response.output.statusCode
  const locale = getLocale(request)
  const errorMessage = statusCodeMessage(locale, statusCode)

  if (isApiError) {
    logApiError(request.logger, response)
  } else if (statusCode >= statusCodes.internalServerError) {
    request.logger.error(response?.stack)
  }

  return h
    .view('error/index', {
      pageTitle: `${translate(locale, 'common.errorPrefix')} ${errorMessage}`,
      heading: statusCode,
      message: errorMessage,
      // crumb adds it to a matched route's page itself; the not-found route needs it set here.
      crumb: request.plugins.crumb
    })
    .code(statusCode)
}
