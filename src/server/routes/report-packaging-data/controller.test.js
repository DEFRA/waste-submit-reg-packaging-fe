import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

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
    expect($('title').text()).toMatch(/^\s*Report packaging data \|/)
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

  test('Should show Home, Manage account and Sign out in the service navigation', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    const $ = load(result)
    const links = $('.govuk-service-navigation a')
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
  let authHeaders

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should show the placeholder start page for the chosen period', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data/start?period=2026-H1',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)

    const $ = load(result)
    expect($('title').text()).toMatch(/^\s*Report packaging data \|/)
    expect($('[data-testid="app-heading-title"]').text().trim()).toBe(
      'Report packaging data'
    )
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June 2026 (H1)'
    )
  })

  test('Should show breadcrumbs back to the list of periods', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data/start?period=2026-H1',
      headers: authHeaders
    })

    const $ = load(result)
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

  test.each([
    ['an unknown period', '/report-packaging-data/start?period=2099-H1'],
    ['no period', '/report-packaging-data/start']
  ])('Should show page not found for %s', async (_, url) => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url,
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toContain('Page not found')
  })
})
