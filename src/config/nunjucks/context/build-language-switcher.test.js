import { buildLanguageSwitcherUrls } from './build-language-switcher.js'

describe('#buildLanguageSwitcherUrls', () => {
  test('Should keep the current path and query', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data/start',
        url: { search: '?period=2026-H1' }
      })
    ).toEqual({
      en: '/report-packaging-data/start?period=2026-H1&lang=en',
      cy: '/report-packaging-data/start?period=2026-H1&lang=cy'
    })
  })

  test('Should default to the root path without a request', () => {
    expect(buildLanguageSwitcherUrls()).toEqual({
      en: '/?lang=en',
      cy: '/?lang=cy'
    })
  })

  test('Should add only lang when the page has no query', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data/start',
        url: { search: '' }
      })
    ).toEqual({
      en: '/report-packaging-data/start?lang=en',
      cy: '/report-packaging-data/start?lang=cy'
    })
  })

  test('Should prefix the links with the forwarded prefix', () => {
    expect(
      buildLanguageSwitcherUrls({
        path: '/report-packaging-data',
        url: { search: '' },
        headers: { 'x-forwarded-prefix': '/submit-packaging' }
      })
    ).toEqual({
      en: '/submit-packaging/report-packaging-data?lang=en',
      cy: '/submit-packaging/report-packaging-data?lang=cy'
    })
  })
})
