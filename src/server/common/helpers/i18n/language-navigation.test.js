import { buildLanguageNavigationItems } from './language-navigation.js'

function mockRequest({ path, search = '', headers = {} }) {
  return { path, url: { search }, headers }
}

describe('#buildLanguageNavigationItems', () => {
  test('Should link to the current page in each language, keeping its query', () => {
    expect(
      buildLanguageNavigationItems(
        mockRequest({
          path: '/report-packaging-data/start',
          search: '?period=2026-H1'
        }),
        'en'
      )
    ).toEqual([
      {
        text: 'English',
        lang: 'en',
        href: '/report-packaging-data/start?period=2026-H1&lang=en',
        current: true
      },
      {
        text: 'Cymraeg',
        lang: 'cy',
        href: '/report-packaging-data/start?period=2026-H1&lang=cy',
        current: false
      }
    ])
  })

  test('Should replace an existing lang query parameter', () => {
    const [english, welsh] = buildLanguageNavigationItems(
      mockRequest({ path: '/report-packaging-data', search: '?lang=cy' }),
      'cy'
    )

    expect(english).toMatchObject({
      href: '/report-packaging-data?lang=en',
      current: false
    })
    expect(welsh).toMatchObject({
      href: '/report-packaging-data?lang=cy',
      current: true
    })
  })

  test('Should prefix the links with the forwarded prefix', () => {
    const [english] = buildLanguageNavigationItems(
      mockRequest({
        path: '/report-packaging-data',
        headers: { 'x-forwarded-prefix': '/submit-packaging' }
      }),
      'en'
    )

    expect(english.href).toBe('/submit-packaging/report-packaging-data?lang=en')
  })
})
