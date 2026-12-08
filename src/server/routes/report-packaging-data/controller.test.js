import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { config } from '#/config/config.js'
import {
  JOURNEY_SESSION_KEY,
  reportPackagingDataStartController
} from './controller.js'
import { dataCollectionPeriods } from './data-collection-periods.js'

const tilesUrl = `${config.get('wasteSubmitRegPackagingApi.baseUrl')}/submission-periods/packaging-tiles?submitterType=DirectProducer&producerSize=Large`

/** A packaging submission period tile, as the backend returns it for a large direct producer. */
function tile({ code = '2026-H1', isOpen = true, name = 'A name' } = {}) {
  return {
    name,
    year: 2026,
    openingDate: '2026-07-01T00:00:00+01:00',
    deadlineDate: '2026-10-01T23:59:00+01:00',
    isOpen,
    dataPeriods: [
      {
        code,
        shortCode: code.split('-')[1],
        description: 'A description',
        startDate: '2026-01-01',
        endDate: '2026-06-30',
        producerSize: 'Large'
      }
    ]
  }
}

// The start page asks the backend whether the period is open, so the tests stand in for it.
// Unless a test says otherwise, the backend offers one open period: 2026 H1.
const fetchMock = vi.fn()

function backendReturns(tiles) {
  fetchMock.mockImplementation(
    async () =>
      new Response(JSON.stringify({ items: tiles }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
  )
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  backendReturns([tile()])
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('#reportPackagingDataController', () => {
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

  test('Should show the data collection periods a producer can report for', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)

    const $ = load(result)
    expect($('head > title').text()).toBe(
      'Report packaging data - Report packaging data - GOV.UK'
    )
    expect($('h1').text().trim()).toBe('Report packaging data')
    expect(result).toContain('govuk-phase-banner')
    expect(result).toContain('Beta')

    const table = $('[data-testid="data-collection-periods"]')
    expect(
      table
        .find('thead th')
        .map((_, th) => $(th).text().trim())
        .get()
    ).toEqual(['Reporting period', 'Deadline', 'Status', 'Action'])

    const rows = table.find('tbody tr')
    expect(rows).toHaveLength(1)

    const cells = rows
      .first()
      .find('th, td')
      .map((_, cell) => $(cell).text().replaceAll(/\s+/g, ' ').trim())
      .get()
    expect(cells).toEqual([
      '2026January to June (H1)',
      '1 October 2026',
      'Not started',
      'Report now for January to June 2026 (H1)'
    ])
  })

  test('Should link the 2026 H1 option to the start page for that period', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    const $ = load(result)
    expect($('[data-testid="report-now-2026-H1"]').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1'
    )
  })

  test('Should show Home in the service navigation, with Sign out in the header', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    const $ = load(result)
    const links = $('.govuk-service-navigation__item a')
      .map((_, a) => ({ text: $(a).text().trim(), href: $(a).attr('href') }))
      .get()

    expect(links).toEqual([{ text: 'Home', href: '/report-packaging-data' }])
    expect($('.app-header__nav-link').text()).toContain('Sign out')
    expect($('.app-header a[href="/sign-out"]').length).toBe(1)
    expect(result).not.toContain('Manage account')
  })

  test('Should prefix the links with the forwarded prefix', async () => {
    const headers = {
      ...authHeaders,
      'x-forwarded-prefix': '/submit-packaging'
    }
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers
    })

    const $ = load(result)
    expect($('[data-testid="report-now-2026-H1"]').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/start?period=2026-H1'
    )
  })

  test('Should escape the period text it shows', async () => {
    dataCollectionPeriods.push({
      id: '2099-"><b>',
      year: 2099,
      months: '<img src=x onerror="alert(1)">',
      half: 'H1',
      deadline: '2099-10-01'
    })

    try {
      const { result } = await server.inject({
        method: 'GET',
        url: '/report-packaging-data',
        headers: authHeaders
      })
      const $ = load(result)

      expect($('[data-testid="data-collection-periods"] img')).toHaveLength(0)
      expect($('[data-testid="data-collection-periods"] tbody b')).toHaveLength(
        0
      )
      expect(
        $('[data-testid="data-collection-periods"] tbody').text()
      ).toContain('<img src=x onerror="alert(1)">')
    } finally {
      dataCollectionPeriods.pop()
    }
  })

  test('Should send a signed-out user to sign in', async () => {
    const { statusCode, headers } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data'
    })

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/signin-oidc')
  })
})

describe('#reportPackagingDataStartController', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function getPage(url, headers) {
    const response = await server.inject({ method: 'GET', url, headers })

    return { ...response, $: load(response.result) }
  }

  test('Should show the start page for the chosen period', async () => {
    const { statusCode, $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect($('html').attr('lang')).toBe('en')
    expect($('head > title').text()).toBe(
      'Report packaging data - Report packaging data - GOV.UK'
    )
    expect($('[data-testid="app-heading-title"]').text().trim()).toBe(
      'Report packaging data'
    )
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June 2026 (H1)'
    )
    expect(
      $('[data-testid="app-heading"]')
        .children()
        .first()
        .is('[data-testid="app-heading-caption"]')
    ).toBe(true)
    expect($('.govuk-phase-banner').length).toBe(1)
    expect(
      $('[data-testid="app-page-body"] h2')
        .map((_, h2) => $(h2).text().trim())
        .get()
    ).toEqual(['Before you start', 'Using an AI assistant'])
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'Read the guidance on:'
    )
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'You’re still responsible for making sure your data is accurate'
    )
  })

  test("Should ask the backend for a large direct producer's periods, with this frontend's API key", async () => {
    await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe(tilesUrl)
    expect(options.headers.Authorization).toMatch(/^Basic /)
  })

  test("Should take the period's text from the locale files, never from the backend", async () => {
    backendReturns([tile({ name: 'Text from the database' })])

    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June 2026 (H1)'
    )
    expect($.html()).not.toContain('Text from the database')
    expect($.html()).not.toContain('A description')
  })

  test('Should link to the guidance in new tabs', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const links = $('[data-testid="guidance-links"] a')
      .map((_, a) => ({
        text: $(a).text().trim(),
        href: $(a).attr('href'),
        target: $(a).attr('target'),
        rel: $(a).attr('rel')
      }))
      .get()

    expect(links).toEqual([
      {
        text: 'Extended producer responsibility for packaging guidance (opens in a new tab)',
        href: 'https://www.gov.uk/government/collections/extended-producer-responsibility-for-packaging',
        target: '_blank',
        rel: 'noreferrer noopener'
      },
      {
        text: 'how to build a CSV file to report your packaging data (opens in a new tab)',
        href: 'https://www.gov.uk/guidance/prepare-your-packaging-data-file',
        target: '_blank',
        rel: 'noreferrer noopener'
      },
      {
        text: 'the Producer Responsibility Obligations (Packaging and Packaging Waste) Regulations 2024 (opens in a new tab)',
        href: 'https://www.legislation.gov.uk/uksi/2024/1332/contents',
        target: '_blank',
        rel: 'noreferrer noopener'
      }
    ])
  })

  test('Should have a Start now button to the next page of the journey', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const startNow = $('[data-testid="start-now"]')
    expect(startNow.text().trim()).toBe('Start now')
    expect(startNow.hasClass('govuk-button--start')).toBe(true)
    expect(startNow.attr('href')).toBe('/report-packaging-data/confirm-period')
  })

  test('Should show breadcrumbs back to the list of periods', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const crumbs = $('.govuk-breadcrumbs__list-item')
      .map((_, item) => ({
        text: $(item).text().trim(),
        href: $(item).find('a').attr('href')
      }))
      .get()

    expect(crumbs).toEqual([
      { text: 'Packaging EPR', href: '/report-packaging-data' },
      { text: 'Report packaging data', href: undefined }
    ])
  })

  test('Should offer the page in Cymraeg, keeping the period', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const items = $('.govuk-language-navigation__list-item')
      .map((_, item) => ({
        text: $(item).text().trim(),
        href: $(item).find('a').attr('href'),
        lang: $(item).children().first().attr('lang')
      }))
      .get()

    expect(items).toEqual([
      { text: 'English', href: undefined, lang: 'en' },
      {
        text: 'Cymraeg',
        href: '/report-packaging-data/start?period=2026-H1&lang=cy',
        lang: 'cy'
      }
    ])
  })

  test('Should show the page in Welsh, marking text whose Welsh is awaited', async () => {
    const { statusCode, $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1&lang=cy',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect($('html').attr('lang')).toBe('cy')
    expect($('head > title').text()).toBe(
      'Rhoi gwybod am ddata pecynwaith - Report packaging data - GOV.UK'
    )
    expect($('[data-testid="app-heading-title"]').text().trim()).toBe(
      'Rhoi gwybod am ddata pecynwaith'
    )
    expect($('[data-testid="app-page-body"] h2').first().text().trim()).toBe(
      'Cyn ichi ddechrau'
    )
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'Darllenwch y canllawiau ar y canlynol:'
    )
    expect($('[data-testid="start-now"]').text().trim()).toBe('Dechrau nawr')
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June 2026 (H1) (welsh)'
    )
    expect($('[data-testid="app-page-body"] h2').last().text().trim()).toBe(
      'Using an AI assistant (welsh)'
    )
    expect($('.govuk-breadcrumbs__link').text().trim()).toBe(
      'Packaging EPR (welsh)'
    )
    expect($('[data-testid="guidance-links"] a').first().text().trim()).toBe(
      'Extended producer responsibility for packaging guidance (opens in a new tab) (welsh)'
    )
    expect($('.govuk-language-navigation__link').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1&lang=en'
    )
  })

  test('Should remember Welsh for the rest of the session', async () => {
    const headers = await signIn(server)
    await getPage(
      '/report-packaging-data/start?period=2026-H1&lang=cy',
      headers
    )

    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      headers
    )

    expect($('html').attr('lang')).toBe('cy')
    expect($('[data-testid="start-now"]').text().trim()).toBe('Dechrau nawr')
  })

  test('Should prefix the links with the forwarded prefix', async () => {
    const { $ } = await getPage('/report-packaging-data/start?period=2026-H1', {
      ...(await signIn(server)),
      'x-forwarded-prefix': '/submit-packaging'
    })

    expect($('[data-testid="start-now"]').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/confirm-period'
    )
    expect($('.govuk-language-navigation__link').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/start?period=2026-H1&lang=cy'
    )
    expect($('.govuk-breadcrumbs__link').attr('href')).toBe(
      '/submit-packaging/report-packaging-data'
    )
  })

  test.each([
    ['no period', '/report-packaging-data/start'],
    ['an empty period', '/report-packaging-data/start?period='],
    [
      'a period given twice',
      '/report-packaging-data/start?period=2026-H1&period=2026-H1'
    ],
    ['a period that is not a code', '/report-packaging-data/start?period=abc'],
    [
      'a period that is markup',
      '/report-packaging-data/start?period=%3Cscript%3E'
    ],
    [
      'a code the locale files have no text for',
      '/report-packaging-data/start?period=2099-H1'
    ]
  ])(
    'Should show page not found for %s, without asking the backend',
    async (_, url) => {
      const { result, statusCode } = await getPage(url, await signIn(server))

      expect(statusCode).toBe(statusCodes.notFound)
      expect(result).toContain('Page not found')
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  test.each([
    ['is not open yet', [tile({ isOpen: false })]],
    ['is not offered to this submitter', [tile({ code: '2025-H2' })]],
    ['is not offered because the backend has no periods', []]
  ])('Should show page not found for a period that %s', async (_, tiles) => {
    backendReturns(tiles)

    const { result, statusCode } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toContain('Page not found')
    // The language links keep the query string, so check the page content only.
    expect(load(result)('main').text()).not.toContain('2026-H1')
  })

  test('Should not start the journey for a period that is not open', async () => {
    backendReturns([tile({ isOpen: false })])
    const headers = await signIn(server)
    await getPage('/report-packaging-data/start?period=2026-H1', headers)

    // With no period chosen, the next page sends the user back to choose one.
    const { statusCode } = await getPage(
      '/report-packaging-data/confirm-period',
      headers
    )

    expect(statusCode).toBe(302)
  })

  test('Should show the service problem page when the backend cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const { result, statusCode } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.serviceUnavailable)
    expect(result).toContain('Sorry, there is a problem with the service')
  })

  test('Should show the something went wrong page when the backend refuses our API key', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    const { statusCode } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.internalServerError)
  })

  test.each([
    ['an unknown period', '/report-packaging-data/start?period=2099-H1'],
    ['no period', '/report-packaging-data/start']
  ])('Should show page not found for %s', async (_, url) => {
    const { result, statusCode } = await getPage(url, await signIn(server))

    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toContain('Page not found')
  })
})

describe('#reportPackagingDataStartController session', () => {
  function showStartPage(session, query) {
    const request = {
      query,
      // The route's checks have passed, and hand the handler the period.
      pre: {
        dataPeriod: {
          id: query.period,
          textKey: `reportPackagingData.periods.${query.period}`
        }
      },
      path: '/report-packaging-data/start',
      url: new URL(
        `http://localhost/report-packaging-data/start?${new URLSearchParams(query)}`
      ),
      headers: {},
      yar: {
        get: (key) => session[key],
        set: (key, value) => {
          session[key] = value
        }
      }
    }

    reportPackagingDataStartController.handler(request, { view: () => null })
  }

  test("Should keep the journey's other answers when the period is unchanged", () => {
    const session = {
      [JOURNEY_SESSION_KEY]: {
        dataCollectionPeriod: '2026-H1',
        confirmed: true
      }
    }

    showStartPage(session, { period: '2026-H1', lang: 'cy' })

    expect(session[JOURNEY_SESSION_KEY]).toEqual({
      dataCollectionPeriod: '2026-H1',
      confirmed: true
    })
  })

  test('Should start the journey afresh for a different period', () => {
    const session = {
      [JOURNEY_SESSION_KEY]: {
        dataCollectionPeriod: '2025-H2',
        confirmed: true
      }
    }

    showStartPage(session, { period: '2026-H1' })

    expect(session[JOURNEY_SESSION_KEY]).toEqual({
      dataCollectionPeriod: '2026-H1'
    })
  })

  test('Should start the journey when there is none yet', () => {
    const session = {}

    showStartPage(session, { period: '2026-H1' })

    expect(session[JOURNEY_SESSION_KEY]).toEqual({
      dataCollectionPeriod: '2026-H1'
    })
  })
})

describe('#reportPackagingDataConfirmPeriodController', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should ask about the period chosen on the start page', async () => {
    const headers = await signIn(server)
    await server.inject({
      method: 'GET',
      url: '/report-packaging-data/start?period=2026-H1',
      headers
    })

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data/confirm-period',
      headers
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(load(result)('h1').text().trim()).toBe(
      'Do you want to report packaging data for January to June 2026 (H1)?'
    )
  })

  test('Should send the user to choose a period when they have not chosen one', async () => {
    const { statusCode, headers } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data/confirm-period',
      headers: await signIn(server)
    })

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/report-packaging-data')
  })
})
