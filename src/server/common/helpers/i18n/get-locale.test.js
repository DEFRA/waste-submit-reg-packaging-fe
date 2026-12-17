import { vi } from 'vitest'

import { SIGN_IN_PATH } from '#/server/auth/constants.js'
import {
  AUTH_LOCALE_SESSION_KEY,
  getLocale,
  getLocaleWithoutLang
} from './get-locale.js'

// A page of the service. The language kept for sign-in is only read on the sign-in return.
function mockRequest({
  path = '/report-packaging-data',
  query = {},
  headers = {},
  authLocale = null,
  yar
} = {}) {
  const defaultYar = {
    get: (key) => (key === AUTH_LOCALE_SESSION_KEY ? authLocale : null)
  }

  return { path, query, headers, yar: yar ?? defaultYar }
}

const signInReturn = (options) =>
  mockRequest({ path: SIGN_IN_PATH, ...options })

describe('#getLocale', () => {
  test('Should use a supported lang query parameter', () => {
    expect(getLocale(mockRequest({ query: { lang: 'cy' } }))).toBe('cy')
  })

  test('Should normalise the lang query parameter', () => {
    expect(getLocale(mockRequest({ query: { lang: ' CY-GB ' } }))).toBe('cy')
  })

  test('Should prefer the lang query parameter to the language kept for sign-in', () => {
    expect(
      getLocale(signInReturn({ query: { lang: 'en' }, authLocale: 'cy' }))
    ).toBe('en')
  })

  test('Should default to English for an unsupported language', () => {
    expect(getLocale(mockRequest({ query: { lang: 'fr' } }))).toBe('en')
  })

  test('Should use the language kept for sign-in when there is no lang query parameter', () => {
    expect(getLocale(signInReturn({ authLocale: 'cy' }))).toBe('cy')
  })

  // A sign-in left unfinished leaves the language in the session: it doesn't change other pages.
  test('Should ignore the language kept for sign-in on other pages', () => {
    expect(getLocale(mockRequest({ authLocale: 'cy' }))).toBe('en')
  })

  test('Should use the browser language when there is no lang query parameter or kept language', () => {
    expect(
      getLocale(
        mockRequest({ headers: { 'accept-language': 'cy-GB,en;q=0.9' } })
      )
    ).toBe('cy')
  })

  test('Should use the browser language when it has a quality value', () => {
    expect(
      getLocale(
        mockRequest({ headers: { 'accept-language': 'cy;q=0.9, en;q=0.8' } })
      )
    ).toBe('cy')
  })

  test.each([
    ['the last supported one', ['fr', 'cy'], 'cy'],
    ['the last supported one, when there are two', ['cy', 'en'], 'en'],
    ['the implied language, when none is supported', ['fr', ''], 'en']
  ])('Should use %s when lang is given more than once', (_, lang, expected) => {
    expect(getLocale(mockRequest({ query: { lang } }))).toBe(expected)
  })

  test.each([
    ['the supported one after an unsupported one', 'fr-FR,cy;q=0.9', 'cy'],
    ['the higher weight', 'en;q=0.5, cy', 'cy'],
    ['the earlier one on a tie', 'cy, en', 'cy'],
    ['the earlier one on a tie, either way', 'en, cy', 'en'],
    ['English when Welsh is not accepted (q=0)', 'cy;q=0, en', 'en'],
    ['English when no language is supported', 'fr-FR, de;q=0.8', 'en'],
    ['English for a header it cannot read', ';;,=q', 'en'],
    ['the other one when a weight is not a number', 'en;q=0.9, cy;q=bad', 'en'],
    ['the other one when a weight is not written q=0.5', 'cy;q = 0, en', 'en']
  ])('Should choose, from the browser languages, %s', (_, header, expected) => {
    expect(
      getLocale(mockRequest({ headers: { 'accept-language': header } }))
    ).toBe(expected)
  })

  test('Should not remember the lang query parameter in the session', () => {
    const set = vi.fn()

    getLocale(
      mockRequest({ query: { lang: 'cy' }, yar: { get: vi.fn(), set } })
    )

    expect(set).not.toHaveBeenCalled()
  })

  test('Should default to English', () => {
    expect(getLocale(mockRequest())).toBe('en')
  })

  test('Should default to English when there is no session', () => {
    expect(getLocale({ query: {}, headers: {} })).toBe('en')
  })

  test('Should default to English when the session cannot be read', () => {
    const yar = {
      get: () => {
        throw new TypeError('yar has not loaded the session')
      }
    }

    expect(getLocale(mockRequest({ yar }))).toBe('en')
  })
})

describe('#getLocaleWithoutLang', () => {
  test('Should ignore the lang query parameter', () => {
    expect(
      getLocaleWithoutLang(
        mockRequest({
          query: { lang: 'en' },
          headers: { 'accept-language': 'cy' }
        })
      )
    ).toBe('cy')
  })

  // What a link is compared with: the page it leads to is never the sign-in return.
  test('Should ignore the language kept for sign-in, even on the sign-in return', () => {
    expect(
      getLocaleWithoutLang(
        signInReturn({ authLocale: 'cy', headers: { 'accept-language': 'en' } })
      )
    ).toBe('en')
  })
})

describe('#getLocale on the sign-in return', () => {
  test('Should prefer the language kept for sign-in to the browser language', () => {
    expect(
      getLocale(
        signInReturn({ authLocale: 'cy', headers: { 'accept-language': 'en' } })
      )
    ).toBe('cy')
  })
})
