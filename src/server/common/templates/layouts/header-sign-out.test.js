import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('Header account links', () => {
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

  test('Signed-out pages keep the GOV.UK header without account links', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/cookies'
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).toEqual(expect.stringContaining('class="govuk-header'))
    expect(result).not.toEqual(expect.stringContaining('Manage account'))
    expect(result).not.toEqual(expect.stringContaining('Sign out'))
  })

  test('Signed-in pages show Sign out above service navigation', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/cookies',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).not.toEqual(expect.stringContaining('Manage account'))
    expect(result).not.toEqual(
      expect.stringContaining(
        'href="http://manage-waste-account.defra.gov.uk/"'
      )
    )
    expect(result).not.toEqual(
      expect.stringContaining('app-header__nav-text--sign-out')
    )
    expect(result).toEqual(expect.stringContaining('href="/sign-out"'))
    expect(result).toEqual(expect.stringContaining('Sign out'))
    expect(result).not.toEqual(expect.stringContaining('GOV.UK One Login'))
    expect(result).not.toEqual(
      expect.stringContaining('https://home.account.gov.uk')
    )
    expect(result.match(/Sign out/g)).toHaveLength(1)

    const signOut = result.indexOf('href="/sign-out"')
    const serviceNavigation = result.indexOf(
      'data-module="govuk-service-navigation"'
    )

    expect(serviceNavigation).toBeGreaterThan(signOut)
  })
})
