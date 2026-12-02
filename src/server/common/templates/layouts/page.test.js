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
      expect(cymraeg.attr('href')).toBe('/report-packaging-data?lang=cy')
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
      expect($('title').text()).toContain('| Riportio data pecynwaith')
      expect($('.govuk-skip-link').text().trim()).toBe(
        'Neidio i’r prif gynnwys'
      )
      expect($('.govuk-service-navigation__service-name').text().trim()).toBe(
        'Riportio data pecynwaith'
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
      expect(toggle.find('a').attr('href')).toBe(
        '/report-packaging-data?lang=en'
      )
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

  describe('Behind a reverse proxy', () => {
    test('Should prefix the service name and language links', async () => {
      const $ = await getPage('/report-packaging-data?lang=en', {
        ...authHeaders,
        'x-forwarded-prefix': '/submit-packaging'
      })

      expect($('.govuk-service-navigation__service-name a').attr('href')).toBe(
        '/submit-packaging/report-packaging-data'
      )
      expect($('[data-testid="language-toggle"] a').attr('href')).toBe(
        '/submit-packaging/report-packaging-data?lang=cy'
      )
    })
  })
})
