import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

const CHECK_YOUR_ANSWERS = '/report-packaging-data/check-your-answers'
const UPLOAD_SUCCESS = '/report-packaging-data/upload-success'

// The start page, which chooses the journey's period, asks the backend whether the period is
// open, so the tests stand in for it: it offers 2026 H1, open.
const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  fetchMock.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              name: 'January to June 2026',
              year: 2026,
              openingDate: '2026-07-01T00:00:00+01:00',
              deadlineDate: '2026-10-01T23:59:00+01:00',
              isOpen: true,
              dataPeriods: [
                {
                  code: '2026-H1',
                  shortCode: 'H1',
                  description: 'A description',
                  startDate: '2026-01-01',
                  endDate: '2026-06-30',
                  producerSize: 'Large'
                }
              ]
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  )
})

afterAll(() => {
  vi.unstubAllGlobals()
})

/** The page's own form, not the cookie banner's. */
function pageForm($) {
  return $('[data-testid="app-page-body"]').closest('form')
}

/** The cookie header with any cookies a response set added, as a browser would send next. */
function withCookiesFrom(headers, response) {
  const set = (response.headers['set-cookie'] ?? []).map(
    (cookie) => cookie.split(';')[0]
  )

  return { ...headers, cookie: [headers.cookie, ...set].join('; ') }
}

describe('the end of the report packaging data journey', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  /** A signed-in user who has chosen 2026 H1 on the start page. */
  async function userWithAPeriod(extraHeaders = {}) {
    const headers = { ...(await signIn(server)), ...extraHeaders }
    await server.inject({
      method: 'GET',
      url: '/report-packaging-data/start?period=2026-H1',
      headers
    })

    return headers
  }

  async function getPage(url, headers) {
    const response = await server.inject({ method: 'GET', url, headers })

    return { response, $: load(response.result ?? '') }
  }

  /** Shows check your upload and presses "Submit packaging data", as a browser would. */
  async function submit(headers) {
    const { response, $ } = await getPage(CHECK_YOUR_ANSWERS, headers)
    const cookieHeaders = withCookiesFrom(headers, response)

    const submitted = await server.inject({
      method: 'POST',
      url: CHECK_YOUR_ANSWERS,
      headers: cookieHeaders,
      payload: { crumb: pageForm($).find('input[name="crumb"]').val() }
    })

    return { submitted, headers: cookieHeaders }
  }

  describe('check your upload (placeholder)', () => {
    test('Should show the period and a Submit packaging data button that posts to itself', async () => {
      const { response, $ } = await getPage(
        CHECK_YOUR_ANSWERS,
        await userWithAPeriod()
      )

      expect(response.statusCode).toBe(statusCodes.ok)
      expect($('h1').text().trim()).toBe('Check your upload')
      expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
        'January to June 2026 (H1)'
      )
      expect(pageForm($).attr('method')).toBe('post')
      expect(pageForm($).attr('action')).toBe(CHECK_YOUR_ANSWERS)
      expect(pageForm($).find('button[type="submit"]').text().trim()).toBe(
        'Submit packaging data'
      )
    })

    test('Should send the user to choose a period when they have not chosen one', async () => {
      const { response } = await getPage(
        CHECK_YOUR_ANSWERS,
        await signIn(server)
      )

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/report-packaging-data')
    })

    test('Should post to the forwarded prefix', async () => {
      const { $ } = await getPage(
        CHECK_YOUR_ANSWERS,
        await userWithAPeriod({ 'x-forwarded-prefix': '/submit-packaging' })
      )

      expect(pageForm($).attr('action')).toBe(
        `/submit-packaging${CHECK_YOUR_ANSWERS}`
      )
    })
  })

  describe('submitting', () => {
    test('Should go on to the packaging report submitted page', async () => {
      const { submitted } = await submit(await userWithAPeriod())

      expect(submitted.statusCode).toBe(302)
      expect(submitted.headers.location).toBe(UPLOAD_SUCCESS)
    })

    test('Should refuse a post without the anti-CSRF token', async () => {
      const headers = await userWithAPeriod()
      const { response } = await getPage(CHECK_YOUR_ANSWERS, headers)

      const submitted = await server.inject({
        method: 'POST',
        url: CHECK_YOUR_ANSWERS,
        headers: withCookiesFrom(headers, response),
        payload: {}
      })

      expect(submitted.statusCode).toBe(statusCodes.forbidden)
    })
  })

  describe('packaging report submitted', () => {
    async function submittedPage(url = UPLOAD_SUCCESS, extraHeaders = {}) {
      const { headers } = await submit(await userWithAPeriod(extraHeaders))

      return getPage(url, headers)
    }

    test('Should say the report was submitted for the period, in a panel that is the page heading', async () => {
      const { response, $ } = await submittedPage()

      expect(response.statusCode).toBe(statusCodes.ok)
      expect($('title').text()).toContain('Packaging report submitted')
      expect($('.govuk-panel h1.govuk-panel__title').text().trim()).toBe(
        'Packaging report submitted'
      )
      expect($('.govuk-panel__body').text().trim()).toBe(
        'January to June 2026 (H1)'
      )
      expect($('h1')).toHaveLength(1)
    })

    test('Should say what happens next', async () => {
      const { $ } = await submittedPage()
      const body = $('[data-testid="app-page-body"]')

      expect(body.find('h2').text().trim()).toBe('What happens next')
      expect(body.text()).toContain(
        'We’ve sent your report to the regulator for approval. They will contact you if they need more information.'
      )
      expect(body.text().replaceAll(/\s+/g, ' ')).toContain(
        'You can view the status of your packaging report from Report packaging data.'
      )
      expect(body.text()).toContain(
        'The regulator needs to approve your report before you can manage your obligations or view your waste disposal fees.'
      )
    })

    test('Should not say a confirmation email was sent, as none is sent yet', async () => {
      const { $ } = await submittedPage()

      expect($('[data-testid="app-page-body"]').text()).not.toMatch(/email/i)
    })

    test('Should link to Report packaging data, to view the status and to return', async () => {
      const { $ } = await submittedPage()

      expect($('[data-testid="view-status"]').attr('href')).toBe(
        '/report-packaging-data'
      )
      expect($('[data-testid="view-status"]').text().trim()).toBe(
        'Report packaging data'
      )
      expect(
        $('[data-testid="return-to-report-packaging-data"]').attr('href')
      ).toBe('/report-packaging-data')
      expect(
        $('[data-testid="return-to-report-packaging-data"]').text().trim()
      ).toBe('Return to Report packaging data')
    })

    test('Should show neither a back link nor breadcrumbs', async () => {
      const { $ } = await submittedPage()

      expect($('.govuk-back-link')).toHaveLength(0)
      expect($('.govuk-breadcrumbs')).toHaveLength(0)
    })

    test('Should prefix the links with the forwarded prefix', async () => {
      const { $ } = await submittedPage(UPLOAD_SUCCESS, {
        'x-forwarded-prefix': '/submit-packaging'
      })

      expect($('[data-testid="view-status"]').attr('href')).toBe(
        '/submit-packaging/report-packaging-data'
      )
      expect(
        $('[data-testid="return-to-report-packaging-data"]').attr('href')
      ).toBe('/submit-packaging/report-packaging-data')
    })

    test('Should offer the page in Cymraeg', async () => {
      const { $ } = await submittedPage()

      expect(
        $('.govuk-language-navigation__link[lang="cy"]').attr('href')
      ).toBe(`${UPLOAD_SUCCESS}?lang=cy`)
    })

    test('Should show the page in Welsh, marking text whose Welsh is awaited', async () => {
      const { $ } = await submittedPage(`${UPLOAD_SUCCESS}?lang=cy`)

      expect($('html').attr('lang')).toBe('cy')
      expect($('.govuk-panel__title').text().trim()).toBe(
        'Packaging report submitted (welsh)'
      )
      expect($('[data-testid="app-page-body"] h2').text().trim()).toBe(
        'Beth sy’n digwydd nesaf'
      )
      expect(
        $('[data-testid="return-to-report-packaging-data"]').text().trim()
      ).toBe('Return to Report packaging data (welsh)')
    })

    test('Should send the user to Report packaging data when they have not submitted', async () => {
      const { response } = await getPage(
        UPLOAD_SUCCESS,
        await userWithAPeriod()
      )

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/report-packaging-data')
    })

    test('Should send the user to Report packaging data when they have not chosen a period', async () => {
      const { response } = await getPage(UPLOAD_SUCCESS, await signIn(server))

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe('/report-packaging-data')
    })
  })
})
