import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { config } from '#/config/config.js'

describe('Shared service header', () => {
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

  beforeEach(() => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
  })

  test.each([
    { path: '/', statusCode: statusCodes.ok },
    { path: '/about', statusCode: statusCodes.ok },
    { path: '/cookies', statusCode: statusCodes.ok },
    { path: '/non-existent-path', statusCode: statusCodes.notFound }
  ])(
    'renders the same service name, navigation, Beta banner and language toggle on $path',
    async ({ path, statusCode }) => {
      const { result, statusCode: responseStatus } = await server.inject({
        method: 'GET',
        url: path,
        headers: authHeaders
      })

      expect(responseStatus).toBe(statusCode)
      expect(result).toEqual(expect.stringContaining(config.get('serviceName')))
      expect(result).toEqual(
        expect.stringContaining('data-module="govuk-service-navigation"')
      )
      expect(result).toMatch(
        /href="\/report-packaging-data"[^>]*>[\s\S]*?Home[\s\S]*?<\/a>/
      )
      expect(result).toContain(config.get('manageAccountUrl'))
      expect(result).toEqual(expect.stringContaining('Manage account'))
      expect(result).toEqual(expect.stringContaining('govuk-phase-banner'))
      expect(result).toEqual(expect.stringContaining('Beta'))
      expect(result).toEqual(
        expect.stringContaining('feedback (opens in a new tab)')
      )
      expect(result).not.toEqual(
        expect.stringContaining('govuk-language-navigation')
      )
      expect(result).toMatch(
        /<footer class="govuk-template__footer"[^>]*>[\s\S]*class="govuk-footer/
      )
    }
  )
})
