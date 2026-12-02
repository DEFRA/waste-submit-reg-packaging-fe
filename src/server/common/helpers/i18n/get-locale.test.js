import { getLocale, USER_LOCALE_SESSION_KEY } from './get-locale.js'

function createYar(initial = {}) {
  const store = new Map(Object.entries(initial))

  return {
    get: (key) => store.get(key),
    set: (key, value) => store.set(key, value),
    store
  }
}

describe('#getLocale', () => {
  test('Should use a supported lang query parameter and remember it', () => {
    const yar = createYar()

    expect(getLocale({ query: { lang: 'cy' }, yar })).toBe('cy')
    expect(yar.store.get(USER_LOCALE_SESSION_KEY)).toBe('cy')
  })

  test('Should remember English too, so later pages stay English', () => {
    const yar = createYar({ [USER_LOCALE_SESSION_KEY]: 'cy' })

    expect(getLocale({ query: { lang: 'en' }, yar })).toBe('en')
    expect(yar.store.get(USER_LOCALE_SESSION_KEY)).toBe('en')
  })

  test('Should use the remembered language when there is no lang query parameter', () => {
    expect(
      getLocale({
        query: {},
        yar: createYar({ [USER_LOCALE_SESSION_KEY]: 'cy' })
      })
    ).toBe('cy')
  })

  test('Should normalise the lang query parameter', () => {
    expect(getLocale({ query: { lang: ' CY-GB ' } })).toBe('cy')
  })

  test('Should default to English for an unsupported language', () => {
    const yar = createYar()

    expect(getLocale({ query: { lang: 'fr' }, yar })).toBe('en')
    expect(yar.store.has(USER_LOCALE_SESSION_KEY)).toBe(false)
  })

  test('Should default to English when the session cannot be read', () => {
    const yar = {
      get: () => {
        throw new Error('Session not loaded')
      }
    }

    expect(getLocale({ query: {}, yar })).toBe('en')
  })

  test('Should still use the lang query parameter when the session cannot be written', () => {
    const yar = {
      set: () => {
        throw new Error('Session not loaded')
      }
    }

    expect(getLocale({ query: { lang: 'cy' }, yar })).toBe('cy')
  })
})
