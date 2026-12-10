import { SIGN_IN_PATH } from '#/server/auth/constants.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { createTestServer } from '#/test-helpers/auth-helper.js'

const found = 302

// The routes a signed-out user may reach. Written out here rather than read from public-paths.js, so making a route
// public means changing this list too. Every other route must send a signed-out user to sign in, including routes
// added later: the tests read the server's own routing table, so a new page is checked without being listed.
const PUBLIC_ROUTES = [
  'GET /cookies',
  'POST /cookies',
  'GET /favicon.ico',
  'GET /health',
  'GET /public/{param*}',
  'GET /sign-out',
  'GET /signin-oidc'
]

/** A URL for a route path, with a sample value in each path parameter. */
function sampleUrl(path) {
  return path.replaceAll(/\{[^}]+\}/g, 'sample')
}

async function requestSignedOut(server, route) {
  const [method, path] = route.split(' ')
  const { statusCode, headers } = await server.inject({
    method,
    url: sampleUrl(path)
  })
  return { statusCode, location: headers.location }
}

const sentToSignIn = ({ statusCode, location }) =>
  statusCode === found && location === SIGN_IN_PATH

describe('#requireAuth', () => {
  let server
  let routes

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
    routes = server
      .table()
      .map(({ method, path }) => `${method.toUpperCase()} ${path}`)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should read the routes from the routing table', () => {
    expect(routes).toEqual(
      expect.arrayContaining([
        'GET /',
        'GET /about',
        'GET /report-packaging-data/submit-packaging-data',
        'POST /report-packaging-data/submit-packaging-data',
        'GET /report-packaging-data/upload-success',
        'GET /report-packaging-data',
        'GET /report-packaging-data/start',
        'GET /report-packaging-data/packaging-report-upload',
        'GET /report-packaging-data/checking-packaging-data-file',
        'GET /report-packaging-data/check-your-answers'
      ])
    )
  })

  test('Should only list public routes the server has', () => {
    expect(routes).toEqual(expect.arrayContaining(PUBLIC_ROUTES))
  })

  test('Should send a signed-out user to sign in from every route that is not public', async () => {
    const protectedRoutes = routes.filter(
      (route) => !PUBLIC_ROUTES.includes(route)
    )
    const notSentToSignIn = []

    for (const route of protectedRoutes) {
      const response = await requestSignedOut(server, route)
      if (!sentToSignIn(response)) {
        const redirect = response.location ? ` to ${response.location}` : ''
        notSentToSignIn.push(
          `${route} answered ${response.statusCode}${redirect}`
        )
      }
    }

    expect(protectedRoutes.length).toBeGreaterThan(0)
    expect(notSentToSignIn).toEqual([])
  })

  test('Should let a signed-out user reach every public route', async () => {
    const sentAway = []

    for (const route of PUBLIC_ROUTES) {
      if (sentToSignIn(await requestSignedOut(server, route))) {
        sentAway.push(route)
      }
    }

    expect(sentAway).toEqual([])
  })

  test.each([
    '/report-packaging-data/start?period=2026-H1',
    '/report-packaging-data/start?period=not-a-period',
    '/report-packaging-data/start'
  ])(
    'Should send a signed-out user to sign in from %s before checking the period',
    async (url) => {
      const { statusCode, headers } = await server.inject({
        method: 'GET',
        url
      })

      expect(statusCode).not.toBe(statusCodes.notFound)
      expect(statusCode).toBe(found)
      expect(headers.location).toBe(SIGN_IN_PATH)
    }
  )
})
