import {
  getLocale,
  getQueryLocale,
  rememberQueryLocale,
  USER_LOCALE_SESSION_KEY
} from './get-locale.js'

function createYar(initial = {}) {
  const store = new Map(Object.entries(initial))

  return {
    get: (key) => store.get(key),
    set: (key, value) => store.set(key, value),
    store
  }
}

describe('#getLocale', () => {
  test('Should use a supported lang query parameter', () => {
    expect(getLocale({ query: { lang: 'cy' }, yar: createYar() })).toBe('cy')
  })

  test('Should prefer the lang query parameter to the remembered language', () => {
    const yar = createYar({ [USER_LOCALE_SESSION_KEY]: 'cy' })

    expect(getLocale({ query: { lang: 'en' }, yar })).toBe('en')
  })

  test('Should not change the session, because it may already have been saved', () => {
    const yar = createYar()

    getLocale({ query: { lang: 'cy' }, yar })

    expect(yar.store.has(USER_LOCALE_SESSION_KEY)).toBe(false)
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
    expect(getLocale({ query: { lang: 'fr' }, yar: createYar() })).toBe('en')
  })

  test('Should default to English when the session cannot be read', () => {
    const yar = {
      get: () => {
        throw new Error('Session not loaded')
      }
    }

    expect(getLocale({ query: {}, yar })).toBe('en')
  })

  test('Should use the lang query parameter when the session cannot be read', () => {
    const yar = {
      get: () => {
        throw new Error('Session not loaded')
      }
    }

    expect(getLocale({ query: { lang: 'cy' }, yar })).toBe('cy')
  })
})

describe('#getQueryLocale', () => {
  test('Should return a supported language', () => {
    expect(getQueryLocale({ query: { lang: 'cy' } })).toBe('cy')
  })

  test('Should return null for an unsupported or missing language', () => {
    expect(getQueryLocale({ query: { lang: 'fr' } })).toBeNull()
    expect(getQueryLocale({ query: {} })).toBeNull()
  })
})

describe('#rememberQueryLocale', () => {
  test('Should remember a supported lang query parameter', () => {
    const yar = createYar()

    rememberQueryLocale({ query: { lang: 'cy' }, yar })

    expect(yar.store.get(USER_LOCALE_SESSION_KEY)).toBe('cy')
  })

  test('Should remember English too, so later pages stay English', () => {
    const yar = createYar({ [USER_LOCALE_SESSION_KEY]: 'cy' })

    rememberQueryLocale({ query: { lang: 'en' }, yar })

    expect(yar.store.get(USER_LOCALE_SESSION_KEY)).toBe('en')
  })

  test('Should not fail when the session is not loaded', () => {
    const yar = {
      set: () => {
        throw new Error('Session not loaded')
      }
    }

    expect(() =>
      rememberQueryLocale({ query: { lang: 'cy' }, yar })
    ).not.toThrow()
  })

  test('Should not change the remembered language for an unsupported or missing one', () => {
    const yar = createYar({ [USER_LOCALE_SESSION_KEY]: 'cy' })

    rememberQueryLocale({ query: { lang: 'fr' }, yar })
    rememberQueryLocale({ query: {}, yar })

    expect(yar.store.get(USER_LOCALE_SESSION_KEY)).toBe('cy')
  })
})
