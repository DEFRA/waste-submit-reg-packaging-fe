import { buildNavigation } from './build-navigation.js'

function mockRequest({ signedIn = true, lang, ...options } = {}) {
  const session = new Map()
  if (signedIn) {
    session.set('credentials', { profile: { id: 'user-1' } })
  }

  return {
    path: '/non-existent-path',
    query: lang ? { lang } : {},
    yar: {
      get: (key) => session.get(key),
      set: (key, value) => session.set(key, value)
    },
    ...options
  }
}

describe('#buildNavigation', () => {
  test('Should show Home, Manage account and Sign out when signed in', () => {
    expect(buildNavigation(mockRequest())).toEqual([
      {
        current: false,
        text: 'Home',
        href: '/report-packaging-data'
      },
      {
        text: 'Manage account',
        href: 'http://manage-waste-account.defra.gov.uk/'
      },
      {
        text: 'Sign out',
        href: '/sign-out'
      }
    ])
  })

  test('Should mark Home as the current page on the report packaging data page', () => {
    const [home] = buildNavigation(
      mockRequest({ path: '/report-packaging-data' })
    )

    expect(home.current).toBe(true)
  })

  test('Should show only Sign in when signed out', () => {
    expect(buildNavigation(mockRequest({ signedIn: false }))).toEqual([
      {
        text: 'Sign in',
        href: '/signin-oidc'
      }
    ])
  })

  test('Should show Home and Manage account, but not Sign in or Sign out, when the session is unavailable', () => {
    const request = mockRequest()
    request.yar.get = () => {
      throw new Error('Session not loaded')
    }

    expect(buildNavigation(request).map(({ text }) => text)).toEqual([
      'Home',
      'Manage account'
    ])
  })

  test('Should show the links in Welsh', () => {
    expect(
      buildNavigation(mockRequest({ lang: 'cy' })).map(({ text }) => text)
    ).toEqual(['Hafan', 'Rheoli’r cyfrif', 'Allgofnodi'])
  })

  test('Should prefix service links, but not the Manage account link, with the forwarded prefix', () => {
    expect(
      buildNavigation(
        mockRequest({
          path: '/report-packaging-data',
          headers: { 'x-forwarded-prefix': '/submit-packaging' }
        })
      ).map(({ href }) => href)
    ).toEqual([
      '/submit-packaging/report-packaging-data',
      'http://manage-waste-account.defra.gov.uk/',
      '/submit-packaging/sign-out'
    ])
  })
})
