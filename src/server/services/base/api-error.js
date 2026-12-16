/**
 * Thrown when a backend API call fails: a non-2xx response, a network error or a timeout.
 * Never carries request headers, so the API key cannot leak into logs.
 *
 * `errorCode` is the backend's own code for what went wrong, from its error body, when it sent one
 * (for example `packaging.step_not_available`). Switch on it, never on the message.
 *
 * `problem` is that error body whole, for the few errors that say more than their code.
 */
export class ApiError extends Error {
  constructor(
    message,
    { serviceName, path, status, errorCode, problem, cause } = {}
  ) {
    super(message, cause ? { cause } : undefined)
    this.name = 'ApiError'
    this.serviceName = serviceName
    this.path = path
    this.status = status
    this.errorCode = errorCode
    this.problem = problem
  }
}
