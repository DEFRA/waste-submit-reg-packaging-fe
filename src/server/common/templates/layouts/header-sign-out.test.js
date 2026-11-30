import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('Header Sign out link', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    server.auth.scheme('signed-in', () => ({
      authenticate(_request, h) {
        return h.authenticated({ credentials: {} })
      }
    }))
    server.auth.strategy('signed-in', 'signed-in')
    server.route({
      method: 'GET',
      path: '/test/signed-in',
      options: { auth: 'signed-in' },
      handler(_request, h) {
        return h.view('home/index', {
          pageTitle: 'Signed in',
          heading: 'Signed in'
        })
      }
    })
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Development shows Sign out without a signed-in user', async () => {
    config.set('isDevelopment', true)

    try {
      const { result, statusCode } = await server.inject({
        method: 'GET',
        url: '/'
      })

      expect(statusCode).toBe(statusCodes.ok)
      expect(result).toEqual(expect.stringContaining('app-header__sign-out'))
      expect(result).toEqual(expect.stringContaining('href="/oidc/logout"'))
      expect(result).toEqual(expect.stringContaining('Sign out'))
      expect(result).not.toEqual(expect.stringContaining('GOV.UK One Login'))
      expect(result).not.toEqual(
        expect.stringContaining('https://home.account.gov.uk')
      )
    } finally {
      config.set('isDevelopment', false)
    }
  })

  test('Signed-out pages keep the GOV.UK header without Sign out', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/'
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).toEqual(expect.stringContaining('class="govuk-header'))
    expect(result).not.toEqual(expect.stringContaining('app-header__sign-out'))
    expect(result).not.toEqual(expect.stringContaining('/oidc/logout'))
    expect(result).not.toEqual(expect.stringContaining('Sign out'))
  })

  test('Signed-in pages show Sign out above service navigation', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/test/signed-in'
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).toEqual(expect.stringContaining('app-header__sign-out'))
    expect(result).toEqual(expect.stringContaining('href="/oidc/logout"'))
    expect(result).toEqual(expect.stringContaining('Sign out'))
    expect(result).not.toEqual(expect.stringContaining('GOV.UK One Login'))
    expect(result).not.toEqual(
      expect.stringContaining('https://home.account.gov.uk')
    )
    expect(result.match(/Sign out/g)).toHaveLength(1)

    const signOut = result.indexOf('app-header__sign-out')
    const serviceNavigation = result.indexOf(
      'data-module="govuk-service-navigation"'
    )

    expect(serviceNavigation).toBeGreaterThan(signOut)
  })
})
