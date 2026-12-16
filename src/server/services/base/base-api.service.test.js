import { BaseApiService } from './base-api.service.js'
import { ApiError } from './api-error.js'

vi.mock('@defra/hapi-tracing', () => ({
  withTraceId: (headerName, headers = {}) => ({
    ...headers,
    [headerName]: 'trace-id-123'
  })
}))

const options = {
  serviceName: 'test-api',
  baseUrl: 'http://backend.test/',
  clientId: 'TestClient',
  clientSecret: 'test-secret'
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('#BaseApiService', () => {
  test('Should send the API key as Basic credentials with the trace header', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))
    const api = new BaseApiService({ ...options, fetchImpl })

    const result = await api.getJson('/describe')

    expect(result).toEqual({ ok: true })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('http://backend.test/describe')
    expect(init.method).toBe('GET')
    expect(init.headers).toEqual({
      Accept: 'application/json',
      Authorization: `Basic ${Buffer.from('TestClient:test-secret').toString('base64')}`,
      'x-cdp-request-id': 'trace-id-123'
    })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  test('Should post a JSON body, with any extra headers beside our own', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ id: 'abc' }))
    const api = new BaseApiService({ ...options, fetchImpl })

    const result = await api.postJson(
      '/things',
      { name: 'A thing' },
      { headers: { 'X-User-Id': 'user-1' } }
    )

    expect(result).toEqual({ id: 'abc' })
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('http://backend.test/things')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"name":"A thing"}')
    expect(init.headers).toEqual({
      'X-User-Id': 'user-1',
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from('TestClient:test-secret').toString('base64')}`,
      'x-cdp-request-id': 'trace-id-123'
    })
  })

  test('Should send extra headers with a GET, and no body', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))
    const api = new BaseApiService({ ...options, fetchImpl })

    await api.getJson('/things/1', { headers: { 'X-User-Id': 'user-1' } })

    const [, init] = fetchImpl.mock.calls[0]
    expect(init.headers['X-User-Id']).toBe('user-1')
    expect(init.headers['Content-Type']).toBeUndefined()
    expect(init.body).toBeUndefined()
  })

  test('Should not let an extra header replace the API key', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))
    const api = new BaseApiService({ ...options, fetchImpl })

    await api.getJson('/things/1', {
      headers: { Authorization: 'Basic other' }
    })

    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe(
      `Basic ${Buffer.from('TestClient:test-secret').toString('base64')}`
    )
  })

  test('Should send no API key to a service that takes none', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))
    const api = new BaseApiService({
      serviceName: 'platform-service',
      baseUrl: 'http://platform.test',
      authenticated: false,
      fetchImpl
    })

    await api.postJson('/initiate', {})

    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBeUndefined()
  })

  test('Should still need a base URL for a service that takes no API key', () => {
    expect(
      () =>
        new BaseApiService({
          serviceName: 'platform-service',
          baseUrl: '',
          authenticated: false
        })
    ).toThrow('missing baseUrl')
  })

  test('Should throw an ApiError with the status when the backend refuses the request', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 401 }))
    const api = new BaseApiService({ ...options, fetchImpl })

    const error = await api.getJson('/describe').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(error.serviceName).toBe('test-api')
    expect(error.path).toBe('/describe')
    expect(error.message).not.toContain('test-secret')
  })

  test('Should throw an ApiError when the request fails', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('fetch failed'))
    const api = new BaseApiService({ ...options, fetchImpl })

    const error = await api.getJson('/describe').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBeUndefined()
    expect(error.cause).toBeInstanceOf(TypeError)
  })

  test("Should carry the backend's errorCode from an error response", async () => {
    const response = new Response(
      JSON.stringify({
        status: 409,
        errorCode: 'packaging.step_not_available'
      }),
      { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
    )
    const api = new BaseApiService({
      ...options,
      fetchImpl: vi.fn().mockResolvedValue(response)
    })

    const error = await api.getJson('/describe').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(409)
    expect(error.errorCode).toBe('packaging.step_not_available')
    expect(error.problem).toEqual({
      status: 409,
      errorCode: 'packaging.step_not_available'
    })
  })

  test.each([
    ['is JSON with no errorCode', '{"status":500}', 'application/json'],
    ['says it is JSON but is not', '<html>', 'application/json'],
    ['is not JSON', 'Bad gateway', 'text/html']
  ])(
    'Should have no errorCode when the error body %s',
    async (_, body, contentType) => {
      const api = new BaseApiService({
        ...options,
        fetchImpl: vi.fn().mockResolvedValue(
          new Response(body, {
            status: 502,
            headers: { 'Content-Type': contentType }
          })
        )
      })

      const error = await api.getJson('/describe').catch((e) => e)

      expect(error).toBeInstanceOf(ApiError)
      expect(error.status).toBe(502)
      expect(error.errorCode).toBeUndefined()
    }
  )

  test('Should cancel the body of a refused response', async () => {
    const response = new Response('refused', { status: 401 })
    const cancel = vi.spyOn(response.body, 'cancel')
    const api = new BaseApiService({
      ...options,
      fetchImpl: vi.fn().mockResolvedValue(response)
    })

    await expect(api.getJson('/describe')).rejects.toBeInstanceOf(ApiError)
    expect(cancel).toHaveBeenCalled()
  })

  test('Should throw an ApiError when a successful response is not JSON', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response('<html></html>', { status: 200 }))
    const api = new BaseApiService({ ...options, fetchImpl })

    const error = await api.getJson('/describe').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.message).toBe(
      'test-api response from /describe was not valid JSON'
    )
    expect(error.cause).toBeInstanceOf(SyntaxError)
  })

  test('Should trim every trailing slash from the base URL', () => {
    const api = new BaseApiService({
      ...options,
      baseUrl: 'http://backend.test///'
    })

    expect(api.baseUrl).toBe('http://backend.test')
  })

  test.each(['baseUrl', 'clientId', 'clientSecret'])(
    'Should refuse to be created without %s',
    (key) => {
      expect(() => new BaseApiService({ ...options, [key]: '' })).toThrow(
        `test-api API is not configured (missing ${key})`
      )
    }
  )

  test('Should not expose the API key as a property', () => {
    const api = new BaseApiService(options)

    expect(JSON.stringify(api)).not.toContain(
      Buffer.from('TestClient:test-secret').toString('base64')
    )
    expect(JSON.stringify(api)).not.toContain('test-secret')
  })
})
