import { config } from '#/config/config.js'
import { createServer } from '#/server/server.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import {
  cookieHeadersFromResponse,
  createTestServer,
  signIn
} from '#/test-helpers/auth-helper.js'

const found = 302

describe('Sign-in, with a mock identity provider', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should send signed-out users to sign in', async () => {
    const response = await server.inject({ method: 'GET', url: '/about' })

    expect(response.statusCode).toBe(found)
    expect(response.headers.location).toBe('/signin-oidc')
  })

  test('Should sign the user in and send them to the home page', async () => {
    const response = await server.inject({ method: 'GET', url: '/signin-oidc' })

    expect(response.statusCode).toBe(found)
    expect(response.headers.location).toBe('/')

    const about = await server.inject({
      method: 'GET',
      url: '/about',
      headers: cookieHeadersFromResponse(response)
    })

    expect(about.statusCode).toBe(statusCodes.ok)
  })

  test('Should return the user to the page they asked for', async () => {
    const signedOut = await server.inject({
      method: 'GET',
      url: '/about?section=2'
    })

    const signedIn = await server.inject({
      method: 'GET',
      url: '/signin-oidc',
      headers: cookieHeadersFromResponse(signedOut)
    })

    expect(signedIn.headers.location).toBe('/about?section=2')
  })

  test('Should return the user to the page they asked for in Welsh, in Welsh', async () => {
    const signedOut = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=cy'
    })

    const signedIn = await server.inject({
      method: 'GET',
      url: '/signin-oidc',
      headers: cookieHeadersFromResponse(signedOut)
    })

    expect(signedIn.headers.location).toBe('/report-packaging-data?lang=cy')
  })

  // A form posted after the session ended has no page to return to, but keeps its language.
  test('Should keep Welsh when a form posted in Welsh sends the user to sign in', async () => {
    const signedOut = await server.inject({
      method: 'POST',
      url: '/report-packaging-data/check-your-answers?submission=abc&lang=cy'
    })

    expect(signedOut.headers.location).toBe('/signin-oidc')

    const signedIn = await server.inject({
      method: 'GET',
      url: '/signin-oidc',
      headers: cookieHeadersFromResponse(signedOut)
    })

    expect(signedIn.headers.location).toBe('/?lang=cy')
  })

  // A sign-in left unfinished leaves Welsh in the session. The next sign-in keeps the language
  // the user is in then, not that one.
  test('Should keep the language of the latest sign-in, not one left unfinished', async () => {
    const welsh = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=cy'
    })
    const session = cookieHeadersFromResponse(welsh)

    await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: session
    })
    const error = await server.inject({
      method: 'GET',
      url: '/signin-oidc?error=access_denied',
      headers: session
    })

    expect(error.result).toContain('<html lang="en"')
  })

  // The language kept for sign-in is only read when B2C sends the user back.
  test('Should not let an unfinished sign-in change the language of other pages', async () => {
    const welsh = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=cy'
    })

    const cookies = await server.inject({
      method: 'GET',
      url: '/cookies',
      headers: cookieHeadersFromResponse(welsh)
    })

    expect(cookies.statusCode).toBe(statusCodes.ok)
    expect(cookies.result).toContain('<html lang="en"')
  })

  test("Should keep English in the sign-in error page's links when the browser language is Welsh", async () => {
    const signedOut = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=en',
      headers: { 'accept-language': 'cy' }
    })

    const error = await server.inject({
      method: 'GET',
      url: '/signin-oidc?error=access_denied',
      headers: {
        ...cookieHeadersFromResponse(signedOut),
        'accept-language': 'cy'
      }
    })

    expect(error.result).toContain('<html lang="en"')
    expect(error.result).toContain('href="/cookies?lang=en"')
  })

  // A browser in Welsh, with English chosen: sign-in keeps English, so it isn't lost to the
  // browser's language on the way back.
  test('Should keep English for sign-in when the browser language is Welsh', async () => {
    const signedOut = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=en',
      headers: { 'accept-language': 'cy' }
    })

    const error = await server.inject({
      method: 'GET',
      url: '/signin-oidc?error=access_denied',
      headers: {
        ...cookieHeadersFromResponse(signedOut),
        'accept-language': 'cy'
      }
    })

    expect(error.result).toContain('<html lang="en"')
  })

  test('Should keep the language only until the user is signed in', async () => {
    const signedOut = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=cy'
    })
    const signedIn = await server.inject({
      method: 'GET',
      url: '/signin-oidc',
      headers: cookieHeadersFromResponse(signedOut)
    })

    const page = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: cookieHeadersFromResponse(signedIn)
    })

    expect(page.result).toContain('<html lang="en"')
  })

  test('Should start a new session when the user signs in', async () => {
    const signedOut = await server.inject({ method: 'GET', url: '/about' })
    const oldSession = cookieHeadersFromResponse(signedOut)

    await signIn(server, oldSession)

    const response = await server.inject({
      method: 'GET',
      url: '/about',
      headers: oldSession
    })

    expect(response.statusCode).toBe(found)
  })

  test('Should show an error when B2C returns an error', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/signin-oidc?error=access_denied'
    })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
    expect(response.result).toContain(
      'Sorry, there is a problem signing you in'
    )
  })

  // B2C returns to /signin-oidc with no ?lang, so the language is kept in the session meanwhile.
  test('Should show the error page in the language the user was in before signing in', async () => {
    const signedOut = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=cy'
    })

    const response = await server.inject({
      method: 'GET',
      url: '/signin-oidc?error=access_denied',
      headers: cookieHeadersFromResponse(signedOut)
    })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
    expect(response.result).toContain('<html lang="cy"')
  })

  test('Should show a sign out link to signed-in users', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/about',
      headers: await signIn(server)
    })

    expect(response.result).toContain('href="/sign-out"')
  })

  test('Should not show a sign out link to signed-out users', async () => {
    const response = await server.inject({ method: 'GET', url: '/cookies' })

    expect(response.statusCode).toBe(statusCodes.ok)
    expect(response.result).not.toContain('href="/sign-out"')
  })

  test('Should sign the user out', async () => {
    const authHeaders = await signIn(server)

    const response = await server.inject({
      method: 'GET',
      url: '/sign-out',
      headers: authHeaders
    })

    // B2C is not configured in tests, so there is no B2C session to end.
    expect(response.statusCode).toBe(found)
    expect(response.headers.location).toBe('/')

    const about = await server.inject({
      method: 'GET',
      url: '/about',
      headers: authHeaders
    })

    expect(about.statusCode).toBe(found)
    expect(about.headers.location).toBe('/signin-oidc')
  })
})

describe('Sign-in, without Azure AD B2C configured', () => {
  let server

  beforeAll(async () => {
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should still serve /health', async () => {
    const response = await server.inject({ method: 'GET', url: '/health' })

    expect(response.statusCode).toBe(statusCodes.ok)
  })

  test('Should show an error instead of signing in', async () => {
    const response = await server.inject({ method: 'GET', url: '/signin-oidc' })

    expect(response.statusCode).toBe(statusCodes.unauthorized)
    expect(response.result).toContain(
      'Sorry, there is a problem signing you in'
    )
  })
})

describe('Sign-in, with Azure AD B2C configured', () => {
  const original = { ...config.get('auth.azureAdB2c') }
  let server

  beforeAll(async () => {
    config.set('auth.azureAdB2c', {
      ...original,
      instance: 'https://tenant.b2clogin.com/',
      domain: 'tenant.onmicrosoft.com',
      userFlow: 'B2C_1A_SignUpSignIn',
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret'
    })
    server = await createServer()
    await server.initialize()
  })

  afterAll(async () => {
    config.set('auth.azureAdB2c', original)
    await server.stop({ timeout: 0 })
  })

  test('Should redirect to B2C with this service’s redirect URI', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/signin-oidc',
      headers: { host: 'localhost:3000' }
    })

    expect(response.statusCode).toBe(found)

    const location = new URL(response.headers.location)
    expect(`${location.origin}${location.pathname}`).toBe(
      'https://tenant.b2clogin.com/tenant.onmicrosoft.com/B2C_1A_SignUpSignIn/oauth2/v2.0/authorize'
    )
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      client_id: 'test-client-id',
      response_type: 'code',
      redirect_uri: 'http://localhost:3000/signin-oidc',
      scope: 'openid profile offline_access',
      code_challenge_method: 'S256'
    })
    // A SHA-256 hash, base64url-encoded: 43 characters.
    expect(location.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/)
  })

  test('Should put the proxy’s path prefix in the redirect URI', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/signin-oidc',
      headers: {
        host: 'localhost:3000',
        'x-forwarded-prefix': '/submit-packaging'
      }
    })

    const location = new URL(response.headers.location)
    expect(location.searchParams.get('redirect_uri')).toBe(
      'http://localhost:3000/submit-packaging/signin-oidc'
    )
  })

  test.each(['access_denied', 'server_error', 'invalid_request'])(
    'Should show an error, when B2C returns %s',
    async (error) => {
      const response = await server.inject({
        method: 'GET',
        url: `/signin-oidc?error=${error}&error_description=Something+went+wrong`,
        headers: { host: 'localhost:3000' }
      })

      expect(response.statusCode).toBe(statusCodes.unauthorized)
      expect(response.headers.location).toBeUndefined()
      expect(response.result).toContain(
        'Sorry, there is a problem signing you in'
      )
    }
  )

  test('Should sign out of B2C and return to this service', async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/sign-out',
      headers: { host: 'localhost:3000' }
    })

    expect(response.statusCode).toBe(found)

    const location = new URL(response.headers.location)
    expect(`${location.origin}${location.pathname}`).toBe(
      'https://tenant.b2clogin.com/tenant.onmicrosoft.com/B2C_1A_SignUpSignIn/oauth2/v2.0/logout'
    )
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(
      'http://localhost:3000/'
    )
  })
})
