import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import {
  JOURNEY_SESSION_KEY,
  reportPackagingDataStartController
} from './controller.js'
import { dataCollectionPeriods } from './data-collection-periods.js'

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
    expect($('head > title').text()).toMatch(
      /^\s*Report packaging data - Report packaging data - GOV\.UK\s*$/
    )
    expect($('h1').text().trim()).toBe('Report packaging data')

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

  test('Should show the service name, then Home, Manage account and Sign out, in the service navigation', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    const $ = load(result)
    expect($('.govuk-service-navigation__service-name').text().trim()).toBe(
      'Report packaging data'
    )
    const links = $('.govuk-service-navigation__list a')
      .map((_, a) => ({ text: $(a).text().trim(), href: $(a).attr('href') }))
      .get()

    expect(links).toEqual([
      { text: 'Home', href: '/report-packaging-data' },
      {
        text: 'Manage account',
        href: 'http://manage-waste-account.defra.gov.uk/'
      },
      { text: 'Sign out', href: '/sign-out' }
    ])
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
    expect($('head > title').text()).toMatch(
      /^\s*Report packaging data - Report packaging data - GOV\.UK\s*$/
    )
    expect($('[data-testid="app-heading-title"]').text().trim()).toBe(
      'Report packaging data'
    )
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June 2026 (H1)'
    )
    expect(
      $('[data-testid="app-heading"] > div')
        .children()
        .first()
        .is('[data-testid="app-heading-caption"]')
    ).toBe(true)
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
        href: '?period=2026-H1&lang=cy',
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
    expect($('head > title').text()).toMatch(
      /^\s*Rhoi gwybod am ddata pecynwaith - Rhoi gwybod am ddata pecynwaith - GOV\.UK\s*$/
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
      '?period=2026-H1&lang=en'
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
    // The language link is only a query string, so the browser keeps the prefixed path.
    expect($('.govuk-language-navigation__link').attr('href')).toBe(
      '?period=2026-H1&lang=cy'
    )
    expect($('.govuk-breadcrumbs__link').attr('href')).toBe(
      '/submit-packaging/report-packaging-data'
    )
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
