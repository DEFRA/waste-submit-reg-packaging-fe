import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'

const FEEDBACK_URL =
  'https://defragroup.eu.qualtrics.com/jfe/form/SV_a2Bm7vw3cht5B6C'

describe('Page template', () => {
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

  async function getPage(url, headers = authHeaders) {
    const { result } = await server.inject({ method: 'GET', url, headers })
    return load(result)
  }

  describe('In English', () => {
    let $

    beforeAll(async () => {
      $ = await getPage('/report-packaging-data?lang=en')
    })

    test('Should set the page language', () => {
      expect($('html').attr('lang')).toBe('en')
    })

    test('Should keep the GOV.UK header inside the template header', () => {
      expect($('header.govuk-template__header .govuk-header')).toHaveLength(1)
    })

    test('Should keep the GOV.UK footer inside the template footer', () => {
      expect($('footer.govuk-template__footer .govuk-footer')).toHaveLength(1)
    })

    test('Should title the page with its title, the service name and GOV.UK', () => {
      expect($('head > title').text().trim()).toBe(
        'Report packaging data - Report packaging data - GOV.UK'
      )
    })

    test('Should show the service name, linking to the service home page', () => {
      const serviceName = $('.govuk-service-navigation__service-name a')

      expect(serviceName.text().trim()).toBe('Report packaging data')
      expect(serviceName.attr('href')).toBe('/report-packaging-data')
    })

    test('Should show the language toggle in the service navigation, with English current', () => {
      const toggle = $(
        '.govuk-service-navigation [data-testid="language-toggle"]'
      )

      expect(toggle.attr('aria-label')).toBe('Language')
      expect(toggle.find('[aria-current="true"]').text().trim()).toBe('English')

      const cymraeg = toggle.find('a.govuk-language-navigation__link')
      expect(cymraeg.text().trim()).toBe('Cymraeg')
      expect(cymraeg.attr('lang')).toBe('cy')
      expect(cymraeg.attr('href')).toBe('?lang=cy')
    })

    test('Should show the Beta banner inside the header, straight after the service navigation', () => {
      expect(
        $(
          'header.govuk-template__header .govuk-service-navigation + [data-testid="phase-banner"]'
        )
      ).toHaveLength(1)
    })

    test('Should show the Beta banner with a link to the feedback survey', () => {
      const banner = $('[data-testid="phase-banner"]')

      expect(banner.attr('role')).toBe('region')
      expect(banner.attr('aria-label')).toBe('Beta banner')
      expect(banner.find('.govuk-tag').text().trim()).toBe('Beta')
      expect(banner.text().replaceAll(/\s+/g, ' ').trim()).toContain(
        'This is a new service - your feedback will help us to improve it.'
      )

      const feedback = banner.find('a')
      expect(feedback.attr('href')).toBe(FEEDBACK_URL)
      expect(feedback.attr('target')).toBe('_blank')
      expect(feedback.attr('rel')).toBe('noreferrer noopener')
    })

    test('Should show the footer links', () => {
      expect(
        $('.govuk-footer__meta .govuk-footer__link')
          .map((_, a) => $(a).text().trim())
          .get()
      ).toEqual([
        'Privacy',
        'Cookies',
        'Accessibility statement',
        'Open Government Licence v3.0',
        '© Crown copyright'
      ])
    })
  })

  describe('In Welsh', () => {
    let $

    beforeAll(async () => {
      $ = await getPage('/report-packaging-data?lang=cy')
    })

    afterAll(async () => {
      // The language choice is kept in the session, so put it back for other tests.
      await getPage('/report-packaging-data?lang=en')
    })

    test('Should set the page language', () => {
      expect($('html').attr('lang')).toBe('cy')
    })

    test('Should show the shared parts of the page in Welsh', () => {
      expect($('title').text()).toContain(
        '- Rhoi gwybod am ddata pecynwaith - GOV.UK'
      )
      expect($('.govuk-skip-link').text().trim()).toBe(
        'Neidio i’r prif gynnwys'
      )
      expect($('.govuk-service-navigation__service-name').text().trim()).toBe(
        'Rhoi gwybod am ddata pecynwaith'
      )
      expect(
        $('.govuk-service-navigation__list a')
          .map((_, a) => $(a).text().trim())
          .get()
      ).toEqual(['Hafan', 'Rheoli’r cyfrif', 'Allgofnodi'])
      expect($('[data-testid="phase-banner"]').attr('aria-label')).toBe(
        'Baner beta'
      )
      expect(
        $('.govuk-footer__meta .govuk-footer__link').first().text().trim()
      ).toBe('Preifatrwydd')
      expect($('.govuk-footer__copyright-logo').text().trim()).toBe(
        '© Hawlfraint y Goron'
      )
    })

    test('Should mark Cymraeg as current and link back to English', () => {
      const toggle = $('[data-testid="language-toggle"]')

      expect(toggle.attr('aria-label')).toBe('Iaith')
      expect(toggle.find('[aria-current="true"]').text().trim()).toBe('Cymraeg')
      expect(toggle.find('a').attr('href')).toBe('?lang=en')
    })
  })

  describe('Signed out', () => {
    test('Should show Sign in, and the language toggle, on a public page', async () => {
      const $ = await getPage('/cookies', {})

      expect(
        $('.govuk-service-navigation__list a')
          .map((_, a) => ({
            text: $(a).text().trim(),
            href: $(a).attr('href')
          }))
          .get()
      ).toEqual([{ text: 'Sign in', href: '/signin-oidc' }])
      expect($('[data-testid="language-toggle"]')).toHaveLength(1)
    })
  })

  describe('Remembering the language', () => {
    let headers

    beforeAll(async () => {
      // A session of its own, so the language chosen here doesn't affect other tests.
      headers = await signIn(server)
    })

    test('Should keep the language chosen with the toggle on later pages', async () => {
      await getPage('/report-packaging-data?lang=cy', headers)

      expect(
        (await getPage('/report-packaging-data', headers))('html').attr('lang')
      ).toBe('cy')
      expect((await getPage('/about', headers))('html').attr('lang')).toBe('cy')
    })

    test('Should keep English once it is chosen again', async () => {
      await getPage('/report-packaging-data?lang=cy', headers)
      await getPage('/report-packaging-data?lang=en', headers)

      expect(
        (await getPage('/report-packaging-data', headers))('html').attr('lang')
      ).toBe('en')
    })
  })

  describe('On a 404 for an unknown URL', () => {
    test('Should show Home and Manage account to a signed-in user, rather than Sign in', async () => {
      const $ = await getPage('/no-such-page')

      expect(
        $('.govuk-service-navigation__list a')
          .map((_, a) => $(a).text().trim())
          .get()
      ).toEqual(['Home', 'Manage account'])
    })

    test('Should keep the language toggle on the same site', async () => {
      const { statusCode, result } = await server.inject({
        method: 'GET',
        url: '//evil.com',
        headers: authHeaders
      })
      const $ = load(result)

      expect(statusCode).toBe(404)
      expect(
        $('[data-testid="language-toggle"] [href]')
          .map((_, a) => $(a).attr('href'))
          .get()
      ).toEqual(['?lang=cy'])
    })
  })

  describe('Behind a reverse proxy', () => {
    test('Should prefix the service name, and leave the language links relative to the page', async () => {
      const $ = await getPage('/report-packaging-data?lang=en', {
        ...authHeaders,
        'x-forwarded-prefix': '/submit-packaging'
      })

      expect($('.govuk-service-navigation__service-name a').attr('href')).toBe(
        '/submit-packaging/report-packaging-data'
      )
      expect($('[data-testid="language-toggle"] a').attr('href')).toBe(
        '?lang=cy'
      )
    })
  })
})
