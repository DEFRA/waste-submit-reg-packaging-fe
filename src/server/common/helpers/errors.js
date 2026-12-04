import { ApiError } from '#/server/services/base/api-error.js'
import { statusCodes } from '../constants/status-codes.js'

function statusCodeMessage(statusCode) {
  switch (statusCode) {
    case statusCodes.notFound:
      return 'Page not found'
    case statusCodes.forbidden:
      return 'Forbidden'
    case statusCodes.unauthorized:
      return 'Unauthorized'
    case statusCodes.badRequest:
      return 'Bad Request'
    case statusCodes.serviceUnavailable:
      return 'Sorry, there is a problem with the service. Try again later.'
    default:
      return 'Something went wrong'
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

export function catchAll(request, h) {
  const { response } = request

  if (!('isBoom' in response)) {
    return h.continue
  }

  const isApiError = response instanceof ApiError
  const statusCode = isApiError
    ? apiErrorStatusCode(response)
    : response.output.statusCode
  const errorMessage = statusCodeMessage(statusCode)

  if (isApiError) {
    logApiError(request.logger, response)
  } else if (statusCode >= statusCodes.internalServerError) {
    request.logger.error(response?.stack)
  }

  return h
    .view('error/index', {
      pageTitle: `Error: ${errorMessage}`,
      heading: statusCode,
      message: errorMessage
    })
    .code(statusCode)
}
