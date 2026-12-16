import { vi } from 'vitest'

import {
  clearAuthLocale,
  localeUrl,
  localeUrlFor,
  persistAuthLocale,
  redirectWithLocale
} from './locale-url.js'

function mockRequest({
  path = '/report-packaging-data',
  query = {},
  headers = {},
  authLocale = null
} = {}) {
  return {
    path,
    query,
    headers,
    yar: { get: (key) => (key === 'authLocale' ? authLocale : null) }
  }
}

describe('#localeUrl', () => {
  test('Should add lang=cy for Welsh', () => {
    expect(localeUrl('/report-packaging-data', 'cy')).toBe(
      '/report-packaging-data?lang=cy'
    )
  })

  test('Should add nothing for English when the next page would be English anyway', () => {
    expect(localeUrl('/report-packaging-data', 'en', 'en')).toBe(
      '/report-packaging-data'
    )
  })

  test('Should add lang=en when the next page would otherwise be Welsh', () => {
    expect(localeUrl('/report-packaging-data', 'en', 'cy')).toBe(
      '/report-packaging-data?lang=en'
    )
  })

  test('Should still add lang=cy when the next page would be Welsh anyway, so the address says so', () => {
    expect(localeUrl('/report-packaging-data', 'cy', 'cy')).toBe(
      '/report-packaging-data?lang=cy'
    )
  })

  test('Should keep the query parameters already there', () => {
    expect(localeUrl('/upload?period=2026-H1', 'cy')).toBe(
      '/upload?period=2026-H1&lang=cy'
    )
  })

  test('Should put lang before a fragment', () => {
    expect(localeUrl('/upload?period=2026-H1#file', 'cy')).toBe(
      '/upload?period=2026-H1&lang=cy#file'
    )
  })

  test('Should leave a link that already names a language', () => {
    expect(localeUrl('/upload?lang=en', 'cy')).toBe('/upload?lang=en')
  })

  test('Should leave a link that names a language before a fragment', () => {
    expect(localeUrl('/upload?lang=en#file', 'cy')).toBe('/upload?lang=en#file')
  })

  test('Should add lang after one that names no supported language, which getLocale then uses', () => {
    expect(localeUrl('/upload?lang=fr', 'cy')).toBe('/upload?lang=fr&lang=cy')
  })

  test('Should add nothing for an unsupported language', () => {
    expect(localeUrl('/upload', 'fr')).toBe('/upload')
  })

  test('Should leave a value that is not a string', () => {
    expect(localeUrl(undefined, 'cy')).toBeUndefined()
  })
})

describe('#localeUrlFor', () => {
  test('Should give a link in Welsh for a Welsh request', () => {
    expect(
      localeUrlFor(mockRequest({ query: { lang: 'cy' } }), '/upload')
    ).toBe('/upload?lang=cy')
  })

  test('Should give a plain link for an English request', () => {
    expect(localeUrlFor(mockRequest(), '/upload')).toBe('/upload')
  })

  test('Should keep English chosen by a user whose browser is in Welsh', () => {
    expect(
      localeUrlFor(
        mockRequest({
          query: { lang: 'en' },
          headers: { 'accept-language': 'cy' }
        }),
        '/upload'
      )
    ).toBe('/upload?lang=en')
  })

  // The sign-in error page, for a user who chose English in a browser in Welsh: the page after it
  // isn't the sign-in return, so it would be Welsh without lang=en.
  test('Should keep English kept for sign-in in links from the sign-in return', () => {
    expect(
      localeUrlFor(
        mockRequest({
          path: '/signin-oidc',
          headers: { 'accept-language': 'cy' },
          authLocale: 'en'
        }),
        '/cookies'
      )
    ).toBe('/cookies?lang=en')
  })

  test('Should keep Welsh kept for sign-in in links from the sign-in return', () => {
    expect(
      localeUrlFor(
        mockRequest({ path: '/signin-oidc', authLocale: 'cy' }),
        '/cookies'
      )
    ).toBe('/cookies?lang=cy')
  })
})

describe('#redirectWithLocale', () => {
  test('Should redirect in Welsh for a Welsh request', () => {
    const h = { redirect: vi.fn() }

    redirectWithLocale(
      h,
      mockRequest({ query: { lang: 'cy' } }),
      '/report-packaging-data'
    )

    expect(h.redirect).toHaveBeenCalledWith('/report-packaging-data?lang=cy')
  })

  test('Should redirect in the language kept for sign-in', () => {
    const h = { redirect: vi.fn() }

    redirectWithLocale(
      h,
      mockRequest({
        headers: { 'accept-language': 'en-GB' },
        path: '/signin-oidc',
        authLocale: 'cy'
      }),
      '/report-packaging-data'
    )

    expect(h.redirect).toHaveBeenCalledWith('/report-packaging-data?lang=cy')
  })

  test('Should not add the forwarded prefix, which the redirects plugin adds', () => {
    const h = { redirect: vi.fn() }

    redirectWithLocale(
      h,
      mockRequest({ headers: { 'x-forwarded-prefix': '/submit' } }),
      '/report-packaging-data'
    )

    expect(h.redirect).toHaveBeenCalledWith('/report-packaging-data')
  })
})

describe('#persistAuthLocale', () => {
  function createYar() {
    const store = new Map()

    return {
      store,
      set: (key, value) => store.set(key, value),
      clear: (key) => store.delete(key)
    }
  }

  test('Should keep Welsh for sign-in', () => {
    const yar = createYar()

    persistAuthLocale({ yar }, 'cy')

    expect(yar.store.get('authLocale')).toBe('cy')
  })

  test('Should forget a language left by an earlier sign-in', () => {
    const yar = createYar()
    yar.set('authLocale', 'cy')

    clearAuthLocale({ yar })

    expect(yar.store.has('authLocale')).toBe(false)
  })

  test('Should keep English too, replacing a language left by an earlier sign-in', () => {
    const yar = createYar()
    yar.set('authLocale', 'cy')

    persistAuthLocale({ yar }, 'en')

    expect(yar.store.get('authLocale')).toBe('en')
  })
})
