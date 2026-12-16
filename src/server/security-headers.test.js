import { createTestServer } from '#/test-helpers/auth-helper.js'

describe('Security headers', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should turn off the deprecated XSS filter of old browsers', async () => {
    const response = await server.inject({ method: 'GET', url: '/cookies' })

    expect(response.headers['x-xss-protection']).toBe('0')
  })

  test('Should keep the page’s path and query out of the Referer sent to other sites', async () => {
    const response = await server.inject({ method: 'GET', url: '/cookies' })

    expect(response.headers['referrer-policy']).toBe(
      'strict-origin-when-cross-origin'
    )
  })
})
