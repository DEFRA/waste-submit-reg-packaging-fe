import { vi } from 'vitest'

import { ApiError } from '#/server/services/base/api-error.js'
import { catchAll } from './errors.js'
import { createServer } from '../../server.js'
import { statusCodes } from '../constants/status-codes.js'

describe('#errors', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should provide expected Not Found page', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/non-existent-path'
    })

    expect(result).toEqual(
      expect.stringContaining(
        'Error: Page not found - Report packaging data - GOV.UK'
      )
    )
    expect(result).toEqual(expect.stringContaining('govuk-phase-banner'))
    expect(result).toEqual(expect.stringContaining('Beta'))
    expect(result).toEqual(expect.stringContaining('govuk-language-navigation'))
    expect(result).not.toEqual(expect.stringContaining('govuk-breadcrumbs'))
    expect(statusCode).toBe(statusCodes.notFound)
  })
})

describe('#catchAll', () => {
  const mockErrorLogger = vi.fn()
  const mockStack = 'Mock error stack'
  const errorPage = 'error/index'
  const mockRequest = (statusCode) => ({
    response: {
      isBoom: true,
      stack: mockStack,
      output: {
        statusCode
      }
    },
    logger: { error: mockErrorLogger },
    state: {},
    plugins: {}
  })
  const mockToolkitView = vi.fn()
  const mockToolkitCode = vi.fn()
  const mockToolkit = {
    view: mockToolkitView.mockReturnThis(),
    code: mockToolkitCode.mockReturnThis()
  }

  test('Should provide expected "Not Found" page', async () => {
    await catchAll(mockRequest(statusCodes.notFound), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Error: Page not found',
      heading: statusCodes.notFound,
      message: 'Page not found'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.notFound)
  })

  test('Should provide expected "Forbidden" page', async () => {
    await catchAll(mockRequest(statusCodes.forbidden), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Error: Forbidden',
      heading: statusCodes.forbidden,
      message: 'Forbidden'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.forbidden)
  })

  test('Should provide expected "Unauthorized" page', async () => {
    await catchAll(mockRequest(statusCodes.unauthorized), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Error: Unauthorized',
      heading: statusCodes.unauthorized,
      message: 'Unauthorized'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.unauthorized)
  })

  test('Should provide expected "Bad Request" page', async () => {
    await catchAll(mockRequest(statusCodes.badRequest), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Error: Bad Request',
      heading: statusCodes.badRequest,
      message: 'Bad Request'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.badRequest)
  })

  test('Should provide expected default page', async () => {
    await catchAll(mockRequest(statusCodes.imATeapot), mockToolkit)

    expect(mockErrorLogger).not.toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Error: Something went wrong',
      heading: statusCodes.imATeapot,
      message: 'Something went wrong'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(statusCodes.imATeapot)
  })

  /** As hapi presents an ApiError that no handler caught: the same error, made a 500. */
  const uncaughtApiError = (details) => ({
    response: Object.assign(
      new ApiError('test-api request to /things failed', {
        serviceName: 'test-api',
        path: '/things',
        ...details
      }),
      { isBoom: true, output: { statusCode: statusCodes.internalServerError } }
    ),
    logger: { error: mockErrorLogger },
    state: {},
    plugins: {}
  })

  test.each([
    ['cannot be reached', { cause: new TypeError('fetch failed') }],
    ['times out', { cause: new DOMException('timed out', 'TimeoutError') }],
    ['fails', { status: 502 }]
  ])(
    'Should provide the service problem page when the backend %s',
    async (_, details) => {
      await catchAll(uncaughtApiError(details), mockToolkit)

      const message =
        'Sorry, there is a problem with the service. Try again later.'
      expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
        pageTitle: `Error: ${message}`,
        heading: statusCodes.serviceUnavailable,
        message
      })
      expect(mockToolkitCode).toHaveBeenCalledWith(
        statusCodes.serviceUnavailable
      )
    }
  )

  test.each([
    ['refuses our API key', { status: 401 }],
    ['rejects the request', { status: 400, errorCode: 'invalid-request' }],
    ['sends a response we cannot use', {}]
  ])(
    'Should provide the "Something went wrong" page when the backend %s',
    async (_, details) => {
      await catchAll(uncaughtApiError(details), mockToolkit)

      expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
        pageTitle: 'Error: Something went wrong',
        heading: statusCodes.internalServerError,
        message: 'Something went wrong'
      })
      expect(mockToolkitCode).toHaveBeenCalledWith(
        statusCodes.internalServerError
      )
    }
  )

  test('Should log a failed backend call once, with its path, status and errorCode', async () => {
    mockErrorLogger.mockClear()

    await catchAll(
      uncaughtApiError({
        status: 409,
        errorCode: 'packaging.step_not_available'
      }),
      mockToolkit
    )

    expect(mockErrorLogger).toHaveBeenCalledTimes(1)
    expect(mockErrorLogger).toHaveBeenCalledWith(
      {
        error: {
          message: 'test-api request to /things failed',
          type: 'ApiError',
          code: 'packaging.step_not_available'
        }
      },
      'Backend test-api request to /things failed'
    )
  })

  test('Should log the cause of a backend call that could not be made', async () => {
    mockErrorLogger.mockClear()
    const cause = Object.assign(new TypeError('fetch failed'), {
      code: 'ECONNREFUSED'
    })

    await catchAll(uncaughtApiError({ cause }), mockToolkit)

    expect(mockErrorLogger).toHaveBeenCalledWith(
      {
        error: {
          message: 'test-api request to /things failed: fetch failed',
          type: 'TypeError',
          code: 'ECONNREFUSED'
        }
      },
      'Backend test-api request to /things failed'
    )
  })

  test('Should provide expected "Something went wrong" page and log error for internalServerError', async () => {
    await catchAll(mockRequest(statusCodes.internalServerError), mockToolkit)

    expect(mockErrorLogger).toHaveBeenCalledWith(mockStack)
    expect(mockToolkitView).toHaveBeenCalledWith(errorPage, {
      pageTitle: 'Error: Something went wrong',
      heading: statusCodes.internalServerError,
      message: 'Something went wrong'
    })
    expect(mockToolkitCode).toHaveBeenCalledWith(
      statusCodes.internalServerError
    )
  })
})
