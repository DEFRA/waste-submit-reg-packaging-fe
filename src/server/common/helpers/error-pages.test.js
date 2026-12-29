import { statusCodes } from '../constants/status-codes.js'
import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'

// Error pages are rendered by catchAll (errors.js), after the route has failed. These check they get what every
// other page gets: the user's cookie choice, so the banner goes once they've chosen, and the anti-CSRF token and
// return URL its form needs to save a choice.

/** The cookies a browser would hold, updated from each response's Set-Cookie headers. */
function cookieJar(initial = '') {
  const cookies = new Map(
    initial
      .split('; ')
      .filter(Boolean)
      .map((pair) => pair.split(/=(.*)/s).slice(0, 2))
  )

  return {
    update(response) {
      for (const header of [response.headers['set-cookie'] ?? []].flat()) {
        const [name, value] = header.split(';')[0].split(/=(.*)/s)
        cookies.set(name, value)
      }
    },
    get header() {
      return [...cookies].map(([name, value]) => `${name}=${value}`).join('; ')
    }
  }
}

const bannerShown = (page) => page.includes('js-cookies-banner')
const hiddenInput = (page, name) =>
  new RegExp(`name="${name}" value="([^"]*)"`).exec(page)?.[1]

describe('#catchAll error pages and the cookie banner', () => {
  let server

  beforeAll(async () => {
    // The journey's pages look up the user's organisation before anything else.
    vi.stubGlobal('fetch', async () =>
      Response.json({ organisationId: 'e2316c5e-d434-41da-8274-494dc0762d20' })
    )
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    vi.unstubAllGlobals()
    await server.stop({ timeout: 0 })
  })

  async function get(url, jar) {
    const response = await server.inject({
      method: 'GET',
      url,
      headers: { cookie: jar.header }
    })
    jar.update(response)
    return response
  }

  async function chooseFromBanner(page, jar, { analytics, async }) {
    const response = await server.inject({
      method: 'POST',
      url: '/cookies',
      headers: { cookie: jar.header },
      payload: {
        crumb: hiddenInput(page, 'crumb'),
        analytics,
        async,
        returnUrl: hiddenInput(page, 'returnUrl')
      }
    })
    jar.update(response)
    return response
  }

  async function signedInJar() {
    return cookieJar((await signIn(server)).cookie)
  }

  test.each([
    ['a URL that no route matches', '/no-such-page'],
    [
      'a route that answers page not found',
      '/report-packaging-data/start?period=2099-H1'
    ]
  ])(
    'Should not show the cookie banner on %s once the user has chosen',
    async (_, url) => {
      const jar = await signedInJar()
      const home = await get('/', jar)
      await chooseFromBanner(home.payload, jar, {
        analytics: false,
        async: true
      })

      const response = await get(url, jar)

      expect(response.statusCode).toBe(statusCodes.notFound)
      expect(bannerShown(response.payload)).toBe(false)
      expect(response.headers['cache-control']).toBe('no-store')
      expect(response.headers['content-security-policy']).toBeDefined()
    }
  )

  test('Should not show the cookie banner on the forbidden page once the user has chosen', async () => {
    const jar = await signedInJar()
    const home = await get('/', jar)
    await chooseFromBanner(home.payload, jar, { analytics: true, async: true })

    const response = await server.inject({
      method: 'POST',
      url: '/cookies',
      headers: { cookie: jar.header },
      payload: { analytics: false, async: true }
    })

    expect(response.statusCode).toBe(statusCodes.forbidden)
    expect(bannerShown(response.payload)).toBe(false)
  })

  test('Should give the banner on an error page an anti-CSRF token and the page to return to', async () => {
    const response = await get('/no-such-page?from=test', await signedInJar())

    expect(response.statusCode).toBe(statusCodes.notFound)
    expect(bannerShown(response.payload)).toBe(true)
    expect(hiddenInput(response.payload, 'crumb')).toMatch(/\S/)
    expect(hiddenInput(response.payload, 'returnUrl')).toBe(
      '/no-such-page?from=test'
    )
  })

  test.each([
    ['a URL that no route matches', '/no-such-page'],
    [
      'a route that answers page not found',
      '/report-packaging-data/start?period=2099-H1'
    ]
  ])(
    'Should save a choice from the banner on %s, and then hide the banner',
    async (_, url) => {
      const jar = await signedInJar()
      const errorPage = await get(url, jar)

      const saved = await chooseFromBanner(errorPage.payload, jar, {
        analytics: true,
        async: true
      })

      expect(saved.statusCode).toBe(200)
      expect(bannerShown((await get(url, jar)).payload)).toBe(false)
    }
  )

  test('Should return the user to the error page after a choice without JavaScript', async () => {
    const jar = await signedInJar()
    const errorPage = await get('/no-such-page?from=test', jar)

    const saved = await chooseFromBanner(errorPage.payload, jar, {
      analytics: false,
      async: false
    })

    expect(saved.statusCode).toBe(302)
    expect(saved.headers.location).toBe('/no-such-page?from=test')
  })

  test('Should still answer page not found to a signed-out user at a URL no route matches', async () => {
    const response = await get('/no-such-page', cookieJar())

    expect(response.statusCode).toBe(statusCodes.notFound)
    expect(response.headers.location).toBeUndefined()
  })

  test("Should still show page not found when the browser's cookies can't be read", async () => {
    const response = await server.inject({
      method: 'GET',
      url: '/no-such-page',
      headers: { cookie: '__proto__=x' }
    })

    expect(response.statusCode).toBe(statusCodes.notFound)
    expect(response.payload).toContain('Page not found')
    expect(bannerShown(response.payload)).toBe(true)
  })
})
