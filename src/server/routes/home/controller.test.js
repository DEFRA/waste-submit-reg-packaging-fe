import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { config } from '#/config/config.js'

const wasteSubmitRegPackagingApiUrl = `${config.get('wasteSubmitRegPackagingApi.baseUrl')}/describe`

const describeResponse = (service) =>
  new Response(JSON.stringify({ service }), { status: 200 })

describe('#homeController', () => {
  let server
  let authHeaders
  const fetchMock = vi.fn()

  beforeAll(async () => {
    vi.stubGlobal('fetch', fetchMock)
    server = await createTestServer()
    await server.initialize()
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
    vi.unstubAllGlobals()
  })

  test('Should provide expected response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/',
      headers: authHeaders
    })

    expect(result).toEqual(expect.stringContaining('Home |'))
    expect(result).toEqual(
      expect.stringContaining('Report packaging data')
    )
    expect(result).toEqual(expect.stringContaining('govuk-phase-banner'))
    expect(result).toEqual(expect.stringContaining('Beta'))
    expect(result).toEqual(expect.stringContaining('href="/about"'))
    expect(result).toEqual(
      expect.stringContaining(
        'govuk-service-navigation__item--active'
      )
    )
    expect(result).toEqual(
      expect.stringContaining('aria-current="page"')
    )
    expect(result).toMatch(
      /govuk-service-navigation__item--active[\s\S]*aria-current="page"[\s\S]*>[\s\S]*Home/
    )
    expect(result).not.toEqual(expect.stringContaining('govuk-breadcrumbs'))
    expect(result).not.toEqual(expect.stringContaining('govuk-back-link'))
    expect(statusCode).toBe(statusCodes.ok)

    const headerStart = result.indexOf('<header class="govuk-template__header"')
    const headerEnd = result.indexOf('</header>')
    const phaseBanner = result.indexOf('govuk-phase-banner')
    const serviceNavigation = result.indexOf(
      'data-module="govuk-service-navigation"'
    )
    const languageNavigation = result.indexOf('govuk-language-navigation')

    expect(headerStart).toBeGreaterThan(-1)
    expect(phaseBanner).toBeGreaterThan(headerStart)
    expect(headerEnd).toBeGreaterThan(phaseBanner)
    expect(serviceNavigation).toBeGreaterThan(-1)
    expect(languageNavigation).toBeGreaterThan(serviceNavigation)
    expect(result).toEqual(
      expect.stringContaining('govuk-service-navigation__inlining-container')
    )
    expect(result).not.toEqual(expect.stringContaining('wce-language-toggle'))
  })

  test('Should show the backend as healthy when it accepts our credentials', async () => {
    fetchMock.mockResolvedValue(
      describeResponse('waste-submit-reg-packaging-api')
    )

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(fetchMock).toHaveBeenCalledWith(
      wasteSubmitRegPackagingApiUrl,
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/^Basic /)
        })
      })
    )
    expect(result).toContain('waste-submit-reg-packaging-api')
    expect(result.match(/>\s*Healthy\s*</g)).toHaveLength(1)
    expect(result).not.toContain('Unavailable')
  })

  test('Should show the backend as unavailable when it refuses our credentials', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).not.toMatch(/>\s*Healthy\s*</)
    expect(result.match(/>\s*Unavailable\s*</g)).toHaveLength(1)
  })

  test('Should still render when the backend cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result.match(/>\s*Unavailable\s*</g)).toHaveLength(1)
  })
})
