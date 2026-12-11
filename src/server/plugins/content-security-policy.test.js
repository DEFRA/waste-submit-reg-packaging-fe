import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { config } from '#/config/config.js'

// Each response gets fresh nonces, so compare policies with them blanked out.
const withoutNonces = (policy) =>
  policy.replaceAll(/'nonce-[^']+'/g, "'nonce-<removed>'")

describe('#contentSecurityPolicy', () => {
  let server
  let authHeaders

  beforeAll(async () => {
    // The home page calls the backend; keep this test off the network.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
    )
    server = await createTestServer()
    server.route({
      method: 'GET',
      path: '/test-only/throws',
      handler: () => {
        throw new Error('Deliberate failure for the CSP test')
      }
    })
    await server.initialize()
    // Every page except /health and /cookies needs sign-in, the test route included.
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
    vi.unstubAllGlobals()
  })

  test('Should set the CSP policy header', async () => {
    const resp = await server.inject({
      method: 'GET',
      url: '/'
    })

    expect(resp.headers['content-security-policy']).toBeDefined()
  })

  // The packaging file upload form posts straight to the CDP uploader, which is on another port
  // when run locally. In CDP it is a path on this service's own host, which 'self' covers.
  test('Should let a form post to the CDP uploader as well as to this service', async () => {
    const resp = await server.inject({ method: 'GET', url: '/cookies' })

    expect(resp.headers['content-security-policy']).toContain(
      `form-action 'self' ${new URL(config.get('cdpUploader.url')).origin}`
    )
  })

  // A browser can be sent to sign in after the upload form is posted: the uploader sends it back
  // here, and the session may have ended since the form was shown. Chrome applies form-action to
  // every redirect that follows a form, so B2C has to be named or the sign-in is blocked.
  describe('where a form may post to, and be redirected after', () => {
    const B2C = 'https://tenant.b2clogin.com'

    /** The form-action sources of the policy built with those environment variables. */
    async function formActionWith(environment) {
      for (const [name, value] of Object.entries(environment)) {
        vi.stubEnv(name, value)
      }
      vi.resetModules()

      const { contentSecurityPolicy } =
        await import('#/server/plugins/content-security-policy.js')

      return contentSecurityPolicy.options.formAction
    }

    afterEach(() => {
      vi.unstubAllEnvs()
      vi.resetModules()
    })

    test('Should name Azure AD B2C, as well as the uploader, when run locally', async () => {
      const formAction = await formActionWith({
        AZURE_AD_B2C_INSTANCE: `${B2C}/`,
        CDP_UPLOADER_URL: 'http://localhost:7337'
      })

      expect(formAction).toEqual(['self', 'http://localhost:7337', B2C])
    })

    test("Should name Azure AD B2C in CDP, where the uploader is on this service's own host", async () => {
      const formAction = await formActionWith({
        NODE_ENV: 'production',
        AZURE_AD_B2C_INSTANCE: B2C
      })

      expect(formAction).toEqual(['self', B2C])
    })

    test.each([
      ['is not configured', ''],
      ['is not a URL', 'not a url']
    ])(
      'Should name no sign-in host when Azure AD B2C %s',
      async (_, instance) => {
        const formAction = await formActionWith({
          NODE_ENV: 'production',
          AZURE_AD_B2C_INSTANCE: instance
        })

        expect(formAction).toEqual(['self'])
      }
    )
  })

  // SUB-431: catchAll replaces the error with a rendered page, and that page
  // must still carry the policy (ZAP rule 10038, "CSP Header Not Set").
  describe('on error pages', () => {
    let pagePolicy

    beforeAll(async () => {
      const page = await server.inject({ method: 'GET', url: '/cookies' })
      pagePolicy = page.headers['content-security-policy']
    })

    test.each([
      {
        name: 'Not Found',
        request: { method: 'GET', url: '/this-page-does-not-exist' },
        statusCode: statusCodes.notFound
      },
      {
        name: 'Forbidden (CSRF check failed)',
        request: { method: 'POST', url: '/cookies', payload: {} },
        statusCode: statusCodes.forbidden
      },
      {
        name: 'Internal Server Error',
        request: { method: 'GET', url: '/test-only/throws' },
        statusCode: statusCodes.internalServerError
      }
    ])(
      'Should set the same CSP header on the $name page',
      async ({ request, statusCode }) => {
        const resp = await server.inject({ ...request, headers: authHeaders })
        const policy = resp.headers['content-security-policy']

        expect(resp.statusCode).toBe(statusCode)
        expect(resp.headers['content-type']).toContain('text/html')
        expect(policy).toBeDefined()
        expect(withoutNonces(policy)).toBe(withoutNonces(pagePolicy))
        expect(policy).toMatch(/script-src [^;]*'nonce-[^']+'/)
      }
    )
  })
})
