import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'

describe('Default breadcrumbs', () => {
  let server
  let authHeaders

  const pages = {
    '/test/hub-page': ['about/index', { pageTitle: 'A hub page' }],
    '/test/own-trail': [
      'about/index',
      {
        pageTitle: 'A hub page',
        breadcrumbs: [
          { text: 'Somewhere else', href: '/somewhere-else' },
          { text: 'A hub page' }
        ]
      }
    ],
    '/test/opted-out': [
      'about/index',
      { pageTitle: 'A hub page', showBreadcrumbs: false }
    ],
    '/test/form-with-back-link': [
      'demo/example-question-page',
      { pageTitle: 'A question', heading: 'A question', backLinkHref: '/prev' }
    ],
    '/test/form-without-back-link': [
      'demo/example-question-page',
      { pageTitle: 'A question', heading: 'A question' }
    ]
  }

  async function render(path) {
    const { result } = await server.inject({
      method: 'GET',
      url: path,
      headers: authHeaders
    })

    return load(result)
  }

  function trail($) {
    return $('.govuk-breadcrumbs__list-item')
      .map((_i, el) => $(el).text().trim())
      .get()
  }

  function breadcrumbs($) {
    return $('.govuk-breadcrumbs')
  }

  beforeAll(async () => {
    server = await createTestServer()

    server.route(
      Object.entries(pages).map(([path, [view, context]]) => ({
        method: 'GET',
        path,
        handler: (_request, h) => h.view(view, context)
      }))
    )

    await server.initialize()
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should show Home > the page title on a page with no trail of its own', async () => {
    const $ = await render('/test/hub-page')

    expect(trail($)).toEqual(['Home', 'A hub page'])
    expect($('.govuk-breadcrumbs__link').attr('href')).toBe(
      '/report-packaging-data'
    )
  })

  test("Should show a page's own trail in place of the default", async () => {
    expect(trail(await render('/test/own-trail'))).toEqual([
      'Somewhere else',
      'A hub page'
    ])
  })

  test('Should show no breadcrumbs on a page that turns them off', async () => {
    expect(breadcrumbs(await render('/test/opted-out'))).toHaveLength(0)
  })

  test('Should show the back link, not breadcrumbs, on a form step that has one', async () => {
    const $ = await render('/test/form-with-back-link')

    expect(breadcrumbs($)).toHaveLength(0)
    expect($('.govuk-back-link').attr('href')).toBe('/prev')
  })

  test('Should show the default trail on a form step with no back link', async () => {
    const $ = await render('/test/form-without-back-link')

    expect(trail($)).toEqual(['Home', 'A question'])
    expect($('.govuk-back-link')).toHaveLength(0)
  })
})
