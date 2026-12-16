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

    expect(result).toEqual(
      expect.stringContaining('About - Report packaging data - GOV.UK')
    )
    expect(result).toEqual(expect.stringContaining('govuk-phase-banner'))
    expect(result).toEqual(expect.stringContaining('Beta'))
    expect(result).toEqual(expect.stringContaining('govuk-language-navigation'))
    expect(result).toEqual(expect.stringContaining('govuk-breadcrumbs'))
    expect(result).toEqual(
      expect.stringContaining('href="/report-packaging-data"')
    )
    expect(result).not.toEqual(expect.stringContaining('Manage account'))
    expect(statusCode).toBe(statusCodes.ok)
  })

  test('Should keep Welsh in the breadcrumb link', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/about?lang=cy',
      headers: authHeaders
    })

    expect(result).toContain(
      '<a class="govuk-breadcrumbs__link" href="/?lang=cy">'
    )
  })
})
