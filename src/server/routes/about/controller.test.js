import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('#aboutController', () => {
  let server
  let authHeaders

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should provide expected response', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/about',
      headers: authHeaders
    })

    expect(result).toEqual(expect.stringContaining('About |'))
    expect(result).toEqual(
      expect.stringContaining('Report packaging data')
    )
    expect(result).toEqual(expect.stringContaining('govuk-phase-banner'))
    expect(result).toEqual(expect.stringContaining('Beta'))
    expect(result).toEqual(
      expect.stringContaining('govuk-language-navigation')
    )
    expect(result).toEqual(
      expect.stringContaining(
        'govuk-service-navigation__item--active'
      )
    )
    expect(result).toEqual(
      expect.stringContaining('aria-current="page"')
    )
    expect(result).toMatch(
      /govuk-service-navigation__item--active[\s\S]*aria-current="page"[\s\S]*>[\s\S]*About/
    )
    expect(statusCode).toBe(statusCodes.ok)
  })
})
