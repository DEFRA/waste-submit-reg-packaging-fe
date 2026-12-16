import { vi } from 'vitest'

import { config } from '#/config/config.js'
import { IdTokenError } from '#/server/auth/azure-ad-b2c.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import {
  signInOidcController,
  signOutController
} from '#/server/routes/auth/controller.js'
import { handleB2cCallbackError } from '#/server/routes/auth/sign-in-oidc.js'

const signInFailedHeading = 'Sorry, there is a problem signing you in'

const credentials = {
  token: 'mock-access-token',
  profile: { sub: '00000000-0000-4000-8000-000000000001' }
}

function createRequest({ auth = {}, query = {}, returnUrl, authLocale } = {}) {
  const session = { authReturnUrl: returnUrl, authLocale }

  return {
    auth: { isAuthenticated: true, credentials, ...auth },
    // The sign-in return, where the language kept for sign-in is read.
    path: '/signin-oidc',
    query,
    headers: {},
    info: { host: 'localhost:3000' },
    logger: { warn: vi.fn() },
    yar: {
      get: vi.fn((key) => session[key]),
      set: vi.fn(),
      reset: vi.fn()
    }
  }
}

function createToolkit() {
  const view = { code: vi.fn().mockReturnThis(), takeover: vi.fn() }
  view.takeover.mockReturnValue('takeover')

  return {
    view: vi.fn(() => view),
    redirect: vi.fn((location) => ({ location })),
    continue: Symbol('continue'),
    viewResponse: view
  }
}

function expectSignInFailedPage(h) {
  expect(h.view).toHaveBeenCalledWith('error/index', {
    pageTitle: `Error: ${signInFailedHeading}`,
    heading: signInFailedHeading,
    message: 'Try again later.'
  })
  expect(h.viewResponse.code).toHaveBeenCalledWith(statusCodes.unauthorized)
  expect(h.redirect).not.toHaveBeenCalled()
}

describe('signInOidcController', () => {
  test('Should start a new session and send the user to the home page', () => {
    const request = createRequest()
    const h = createToolkit()

    const response = signInOidcController.handler(request, h)

    expect(response).toEqual({ location: '/' })
    expect(request.yar.set).toHaveBeenCalledWith('credentials', credentials)
    expect(request.yar.reset.mock.invocationCallOrder[0]).toBeLessThan(
      request.yar.set.mock.invocationCallOrder[0]
    )
  })

  test('Should return the user to a safe stored return URL', () => {
    const request = createRequest({ returnUrl: '/about?section=2' })

    const response = signInOidcController.handler(request, createToolkit())

    expect(response).toEqual({ location: '/about?section=2' })
  })

  test('Should return the user in the language they were in before signing in', () => {
    const request = createRequest({
      returnUrl: '/report-packaging-data',
      authLocale: 'cy'
    })

    const response = signInOidcController.handler(request, createToolkit())

    expect(response).toEqual({ location: '/report-packaging-data?lang=cy' })
  })

  test('Should send the user home in the language they were in, when there is no return URL', () => {
    const request = createRequest({ authLocale: 'cy' })

    const response = signInOidcController.handler(request, createToolkit())

    expect(response).toEqual({ location: '/?lang=cy' })
  })

  test('Should not add the language twice to a return URL that names it', () => {
    const request = createRequest({
      returnUrl: '/report-packaging-data?lang=cy',
      authLocale: 'cy'
    })

    const response = signInOidcController.handler(request, createToolkit())

    expect(response).toEqual({ location: '/report-packaging-data?lang=cy' })
  })

  test.each(['https://example.com/', '//example.com/'])(
    'Should ignore the unsafe stored return URL %s',
    (returnUrl) => {
      const request = createRequest({ returnUrl })

      const response = signInOidcController.handler(request, createToolkit())

      expect(response).toEqual({ location: '/' })
    }
  )

  test('Should show the error page when sign-in failed', () => {
    const request = createRequest({
      auth: { isAuthenticated: false, credentials: undefined }
    })
    const h = createToolkit()

    signInOidcController.handler(request, h)

    expectSignInFailedPage(h)
    expect(request.logger.warn).toHaveBeenCalledWith(
      {},
      'Azure AD B2C sign-in failed'
    )
    expect(request.yar.reset).not.toHaveBeenCalled()
    expect(request.yar.set).not.toHaveBeenCalled()
  })

  test('Should show the error page when the token has no user identifier', () => {
    const request = createRequest({
      auth: { credentials: { token: 'mock-access-token', profile: {} } }
    })
    const h = createToolkit()

    signInOidcController.handler(request, h)

    expectSignInFailedPage(h)
    expect(request.logger.warn).toHaveBeenCalledWith(
      {},
      'Azure AD B2C sign-in completed without a user identifier in the token'
    )
    expect(request.yar.set).not.toHaveBeenCalled()
  })

  describe('When the sign-in failed with an error', () => {
    const isProduction = config.get('isProduction')

    afterEach(() => {
      config.set('isProduction', isProduction)
    })

    test('Should log the error locally', () => {
      config.set('isProduction', false)
      const error = new Error('Token exchange failed')
      const request = createRequest({
        auth: { isAuthenticated: false, error }
      })

      signInOidcController.handler(request, createToolkit())

      expect(request.logger.warn).toHaveBeenCalledWith(
        { err: error },
        'Azure AD B2C sign-in failed'
      )
    })

    test('Should not log the error in production', () => {
      config.set('isProduction', true)
      const request = createRequest({
        auth: {
          isAuthenticated: false,
          error: new Error('Token exchange failed')
        }
      })

      signInOidcController.handler(request, createToolkit())

      expect(request.logger.warn).toHaveBeenCalledWith(
        {},
        'Azure AD B2C sign-in failed'
      )
    })

    test('Should log why an ID token was refused, in production', () => {
      config.set('isProduction', true)
      const request = createRequest({
        auth: {
          isAuthenticated: false,
          error: new IdTokenError('id-token-expired')
        }
      })

      signInOidcController.handler(request, createToolkit())

      expect(request.logger.warn).toHaveBeenCalledWith(
        { code: 'id-token-expired' },
        'Azure AD B2C sign-in failed'
      )
    })
  })
})

describe('handleB2cCallbackError', () => {
  test('Should continue to sign-in when B2C returned no error', () => {
    const h = createToolkit()

    expect(handleB2cCallbackError(createRequest(), h)).toBe(h.continue)
    expect(h.view).not.toHaveBeenCalled()
  })

  test('Should show the error page, without running sign-in, when B2C returned an error', () => {
    const request = createRequest({
      auth: { isAuthenticated: false, credentials: undefined },
      query: { error: 'server_error' }
    })
    const h = createToolkit()

    const response = handleB2cCallbackError(request, h)

    expect(response).toBe('takeover')
    expectSignInFailedPage(h)
    expect(request.logger.warn).toHaveBeenCalledWith(
      {},
      'Azure AD B2C returned a sign-in error'
    )
  })
})

describe('signOutController', () => {
  const original = { ...config.get('auth.azureAdB2c') }
  const configured = {
    ...original,
    instance: 'https://tenant.b2clogin.com/',
    domain: 'tenant.onmicrosoft.com',
    userFlow: 'B2C_1A_SignUpSignIn',
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret'
  }

  afterEach(() => {
    config.set('auth.azureAdB2c', original)
  })

  function signOutLocation(request) {
    return new URL(signOutController.handler(request, createToolkit()).location)
  }

  test('Should end the session and go to the home page when B2C is not configured', () => {
    const request = createRequest()

    const response = signOutController.handler(request, createToolkit())

    expect(request.yar.reset).toHaveBeenCalled()
    expect(response).toEqual({ location: '/' })
  })

  test('Should end the session and sign out of B2C', () => {
    config.set('auth.azureAdB2c', {
      ...configured,
      cookie: { ...original.cookie, secure: false }
    })
    const request = createRequest()

    const location = signOutLocation(request)

    expect(request.yar.reset).toHaveBeenCalled()
    expect(`${location.origin}${location.pathname}`).toBe(
      'https://tenant.b2clogin.com/tenant.onmicrosoft.com/B2C_1A_SignUpSignIn/oauth2/v2.0/logout'
    )
    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(
      'http://localhost:3000/'
    )
  })

  test('Should return the user over https when the cookie is secure', () => {
    config.set('auth.azureAdB2c', {
      ...configured,
      cookie: { ...original.cookie, secure: true }
    })

    const location = signOutLocation(createRequest())

    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(
      'https://localhost:3000/'
    )
  })

  test('Should return the user under the proxy’s path prefix', () => {
    config.set('auth.azureAdB2c', {
      ...configured,
      cookie: { ...original.cookie, secure: true }
    })
    const request = {
      ...createRequest(),
      headers: { 'x-forwarded-prefix': '/submit-packaging' }
    }

    const location = signOutLocation(request)

    expect(location.searchParams.get('post_logout_redirect_uri')).toBe(
      'https://localhost:3000/submit-packaging/'
    )
  })
})
