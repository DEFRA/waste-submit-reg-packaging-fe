import { buildLanguageSwitcherUrls } from './build-language-switcher.js'

describe('#buildLanguageSwitcherUrls', () => {
  test('Should keep the current query', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data/start',
        url: { search: '?period=2026-H1' }
      })
    ).toEqual({
      en: '?period=2026-H1&lang=en',
      cy: '?period=2026-H1&lang=cy'
    })
  })

  test('Should replace a lang parameter already in the query', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data/start',
        url: { search: '?lang=cy&period=2026-H1' }
      })
    ).toEqual({
      en: '?lang=en&period=2026-H1',
      cy: '?lang=cy&period=2026-H1'
    })
  })

  test('Should add only lang when the page has no query', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data/start',
        url: { search: '' }
      })
    ).toEqual({
      en: '?lang=en',
      cy: '?lang=cy'
    })
  })

  test('Should add only lang without a request', () => {
    expect(buildLanguageSwitcherUrls()).toEqual({
      en: '?lang=en',
      cy: '?lang=cy'
    })
  })

  test('Should not link to another site from a protocol-relative path', () => {
    const urls = buildLanguageSwitcherUrls({
      path: '//evil.com',
      url: { search: '' }
    })

    expect(urls).toEqual({ en: '?lang=en', cy: '?lang=cy' })
  })

  test('Should leave a reverse proxy prefix to the browser, which keeps the page’s path', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data',
        url: { search: '' },
        headers: { 'x-forwarded-prefix': '/submit-packaging' }
      })
    ).toEqual({
      en: '?lang=en',
      cy: '?lang=cy'
    })
  })
})
