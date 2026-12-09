import { withTraceId } from '@defra/hapi-tracing'

import { config } from '#/config/config.js'
import { ApiError } from './api-error.js'

/**
 * Calls a backend API server side, authenticating with an API key sent as HTTP Basic credentials
 * (`Authorization: Basic base64(clientId:secret)`).
 *
 * A slimmed-down copy of the Manage Obligations frontend's base API service
 * (DEFRA/waste-obligations-frontend, src/server/services/base/base-api.service.js): Basic auth only,
 * without its OAuth, caching or retry layers.
 *
 * `authenticated: false` is for a platform service that takes no API key, such as the CDP uploader.
 */
export class BaseApiService {
  #authorization

  constructor({
    serviceName,
    baseUrl,
    clientId,
    clientSecret,
    authenticated = true,
    timeoutMs = config.get('backendApiTimeoutMs'),
    fetchImpl = (...args) => fetch(...args)
  }) {
    const required = authenticated
      ? { baseUrl, clientId, clientSecret }
      : { baseUrl }
    const missing = Object.entries(required)
      .filter(([, value]) => !value?.trim())
      .map(([key]) => key)

    if (missing.length > 0) {
      throw new Error(
        `${serviceName} API is not configured (missing ${missing.join(', ')})`
      )
    }

    this.serviceName = serviceName
    this.baseUrl = trimTrailingSlashes(baseUrl)
    this.timeoutMs = timeoutMs
    this.fetchImpl = fetchImpl
    this.#authorization = authenticated
      ? basicCredentials(clientId, clientSecret)
      : undefined
  }

  /**
   * @param {string} path
   * @param {{ headers?: Record<string, string> }} [options] - headers to send with our own
   */
  getJson(path, { headers } = {}) {
    return this.#requestJson('GET', path, { headers })
  }

  /**
   * @param {string} path
   * @param {object} body - sent as JSON
   * @param {{ headers?: Record<string, string> }} [options] - headers to send with our own
   */
  postJson(path, body, { headers } = {}) {
    return this.#requestJson('POST', path, { headers, body })
  }

  async #requestJson(method, path, { headers = {}, body }) {
    let response

    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: withTraceId(config.get('tracing.header'), {
          ...headers,
          Accept: 'application/json',
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(this.#authorization && { Authorization: this.#authorization })
        }),
        ...(body !== undefined && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(this.timeoutMs)
      })
    } catch (error) {
      throw new ApiError(`${this.serviceName} request to ${path} failed`, {
        serviceName: this.serviceName,
        path,
        cause: error
      })
    }

    if (!response.ok) {
      const problem = await readProblem(response)

      throw new ApiError(
        `${this.serviceName} request to ${path} returned ${response.status}`,
        {
          serviceName: this.serviceName,
          path,
          status: response.status,
          errorCode:
            typeof problem?.errorCode === 'string'
              ? problem.errorCode
              : undefined,
          problem
        }
      )
    }

    try {
      return await response.json()
    } catch (error) {
      throw new ApiError(
        `${this.serviceName} response from ${path} was not valid JSON`,
        {
          serviceName: this.serviceName,
          path,
          status: response.status,
          cause: error
        }
      )
    }
  }
}

/**
 * An error response's JSON body, if it has one: the backend's problem details, with its `errorCode`.
 * Either way the body is finished with, which releases the connection rather than leaving it to
 * garbage collection.
 */
async function readProblem(response) {
  if (!response.headers.get('content-type')?.includes('json')) {
    await response.body?.cancel().catch(() => {})
    return undefined
  }

  try {
    const problem = await response.json()
    return problem !== null && typeof problem === 'object' ? problem : undefined
  } catch {
    return undefined
  }
}

/** HTTP Basic credentials: the client id and secret, as the backend's API key. */
function basicCredentials(clientId, clientSecret) {
  const encoded = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')

  return `Basic ${encoded}`
}

/** Loop rather than regex, which Sonar flags as a slow-regex hotspot. */
export function trimTrailingSlashes(value) {
  let end = value.length
  while (end > 0 && value[end - 1] === '/') {
    end -= 1
  }
  return value.slice(0, end)
}
