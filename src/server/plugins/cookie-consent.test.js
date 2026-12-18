import { vi } from 'vitest'

import { config } from '#/config/config.js'
import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'

import { currentPathFor } from './cookie-consent.js'

// The layout only adds Google Tag Manager when a container is configured, and the config is read on import.
vi.hoisted(() => {
  process.env.GOOGLE_TAG_MANAGER_KEY = 'GTM-TEST123'
})

// What the cookie banner does across pages: it shows until the user accepts or rejects analytics cookies, from the
// banner (with or without JavaScript) or the cookies page, and then it's gone. Google Tag Manager is only on the page
// once they've accepted. The banner's own script (src/client/javascripts/cookies.js) runs in the browser, so the
// journey tests cover it.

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
const tagManagerLoaded = (page) =>
  page.includes('https://www.googletagmanager.com/gtm.js')
const cookieNamePolicy = config.get('cookieConsent.name')
const crumbFrom = (page) => /name="crumb" value="([^"]*)"/.exec(page)?.[1]

describe('#cookieConsent', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function signedIn() {
    return cookieJar((await signIn(server)).cookie)
  }

  async function get(url, jar) {
    const response = await server.inject({
      method: 'GET',
      url,
      headers: { cookie: jar.header }
    })
    jar.update(response)
    return response
  }

  // As the banner's script sends it: JSON, with the crumb in the body.
  async function chooseWithScript(jar, page, analytics) {
    const response = await server.inject({
      method: 'POST',
      url: '/cookies',
      headers: { cookie: jar.header },
      payload: { crumb: crumbFrom(page), analytics, async: true }
    })
    jar.update(response)
    return response
  }

  // As the browser submits the banner's or the cookies page's form without JavaScript.
  async function chooseWithForm(jar, page, fields) {
    const response = await server.inject({
      method: 'POST',
      url: '/cookies',
      headers: {
        cookie: jar.header,
        'content-type': 'application/x-www-form-urlencoded'
      },
      payload: new URLSearchParams({
        crumb: crumbFrom(page),
        ...fields
      }).toString()
    })
    jar.update(response)
    return response
  }

  test('Should show the banner, and not load Google Tag Manager, before the user has chosen', async () => {
    const { payload } = await get('/about', await signedIn())

    expect(bannerShown(payload)).toBe(true)
    expect(tagManagerLoaded(payload)).toBe(false)
  })

  test.each([
    ['accepting', true],
    ['rejecting', false]
  ])(
    'Should hide the banner on the next page after %s analytics cookies from the banner',
    async (_, analytics) => {
      const jar = await signedIn()
      const about = await get('/about', jar)

      const saved = await chooseWithScript(jar, about.payload, analytics)
      const next = await get('/', jar)

      expect(saved.statusCode).toBe(200)
      expect(bannerShown(next.payload)).toBe(false)
      expect(tagManagerLoaded(next.payload)).toBe(analytics)
    }
  )

  test.each([
    ['accepting', 'true'],
    ['rejecting', 'false']
  ])(
    'Should return to the page with the banner gone after %s analytics cookies from the banner without JavaScript',
    async (_, analytics) => {
      const jar = await signedIn()
      const about = await get('/about', jar)

      const saved = await chooseWithForm(jar, about.payload, {
        analytics,
        async: 'false',
        returnUrl: '/about'
      })

      expect(saved.statusCode).toBe(302)
      expect(saved.headers.location).toBe('/about')
      expect(bannerShown((await get('/about', jar)).payload)).toBe(false)
    }
  )

  test('Should hide the banner after the user chooses on the cookies page', async () => {
    const jar = cookieJar()
    const cookiesPage = await get('/cookies', jar)

    const saved = await chooseWithForm(jar, cookiesPage.payload, {
      analytics: 'true'
    })
    const updated = await get(saved.headers.location, jar)

    expect(saved.headers.location).toBe('/cookies?updated=true')
    expect(bannerShown(updated.payload)).toBe(false)
    expect(tagManagerLoaded(updated.payload)).toBe(true)
  })

  test('Should stop loading Google Tag Manager, and keep the banner hidden, when the user changes to reject', async () => {
    const jar = await signedIn()
    const about = await get('/about', jar)
    await chooseWithScript(jar, about.payload, true)

    const cookiesPage = await get('/cookies', jar)
    await chooseWithForm(jar, cookiesPage.payload, { analytics: 'false' })
    const next = await get('/about', jar)

    expect(bannerShown(next.payload)).toBe(false)
    expect(tagManagerLoaded(next.payload)).toBe(false)
  })

  // Without Path=/ a browser keeps the cookie to the folder of the page that set it, so a first visit to a deeper page
  // leaves an unconfirmed copy there that's sent alongside the user's choice, and the banner comes back on those pages.
  test('Should set the cookie choice for the whole site, wherever the user first lands', async () => {
    const policyCookie = (response) =>
      [response.headers['set-cookie'] ?? []]
        .flat()
        .find((header) => header.startsWith(`${cookieNamePolicy}=`))

    const jar = await signedIn()
    const firstPage = await get('/a/deeper/page', jar)
    const saved = await chooseWithScript(jar, firstPage.payload, true)

    expect(policyCookie(firstPage)).toContain('; Path=/')
    expect(policyCookie(saved)).toContain('; Path=/')
  })

  test("Should leave an unsupported lang out of the banner's return address, so the page doesn't echo it", async () => {
    const jar = await signedIn()
    const returnUrlOf = (page) =>
      /name="returnUrl" value="([^"]*)"/.exec(page)?.[1]

    const attacked = await get('/cookies?lang=en+AND+1%3D1+--+', jar)
    const welsh = await get('/cookies?lang=cy', jar)

    expect(bannerShown(attacked.payload)).toBe(true)
    expect(returnUrlOf(attacked.payload)).toBe('/cookies')
    expect(attacked.payload).not.toContain('1%3D1')
    expect(returnUrlOf(welsh.payload)).toBe('/cookies?lang=cy')
  })
})

describe('#currentPathFor', () => {
  const requestFor = (path, search = '') => ({ path, url: { search } })

  test('Should give the address as it came when it has no lang', () => {
    expect(currentPathFor(requestFor('/about'))).toBe('/about')
    expect(
      currentPathFor(
        requestFor('/report-packaging-data/start', '?period=2026-H1&x=a%20b')
      )
    ).toBe('/report-packaging-data/start?period=2026-H1&x=a%20b')
  })

  test('Should give the address as it came when its lang is en or cy', () => {
    expect(currentPathFor(requestFor('/about', '?lang=cy'))).toBe(
      '/about?lang=cy'
    )
    expect(
      currentPathFor(
        requestFor('/report-packaging-data/start', '?period=2026-H1&lang=en')
      )
    ).toBe('/report-packaging-data/start?period=2026-H1&lang=en')
  })

  test('Should leave out a lang the service does not support, keeping the other parameters', () => {
    expect(currentPathFor(requestFor('/about', '?lang=fr'))).toBe('/about')
    expect(
      currentPathFor(
        requestFor(
          '/report-packaging-data/start',
          '?period=2026-H1&lang=cy%27+AND+%271%27%3D%271%27+--+'
        )
      )
    ).toBe('/report-packaging-data/start?period=2026-H1')
  })

  test('Should give a supported lang as en or cy, so nothing after it is echoed', () => {
    expect(currentPathFor(requestFor('/about', '?lang=CY'))).toBe(
      '/about?lang=cy'
    )
    expect(currentPathFor(requestFor('/about', '?lang=cy-GB'))).toBe(
      '/about?lang=cy'
    )
    expect(currentPathFor(requestFor('/about', '?lang=cy-%3Cscript%3E'))).toBe(
      '/about?lang=cy'
    )
  })

  test('Should keep the supported langs in order, so the page language is unchanged (the last one wins)', () => {
    expect(
      currentPathFor(requestFor('/about', '?lang=en&lang=junk&lang=cy'))
    ).toBe('/about?lang=en&lang=cy')
  })
})
