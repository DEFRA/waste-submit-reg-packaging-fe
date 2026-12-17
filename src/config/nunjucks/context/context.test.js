import { vi } from 'vitest'

const mockReadFileSync = vi.fn()
const mockLoggerError = vi.fn()
const mockLoggerWarn = vi.fn()

vi.mock('node:fs', async () => {
  const nodeFs = await import('node:fs')

  return {
    ...nodeFs,
    // Only the Vite manifest is mocked: the locale files are read for real, for the page's text.
    readFileSync: (filePath, ...options) =>
      String(filePath).endsWith('manifest.json')
        ? mockReadFileSync()
        : nodeFs.readFileSync(filePath, ...options)
  }
})
vi.mock('../../../server/common/helpers/logging/logger.js', () => ({
  createLogger: () => ({ error: mockLoggerError, warn: mockLoggerWarn })
}))
vi.mock(import('#/config/config.js'), async (importOriginal) => {
  const originalModule = await importOriginal()
  return {
    config: {
      get(key) {
        if (key === 'isProduction') return true
        return originalModule.config.get(key)
      }
    }
  }
})

// The context for a signed-out request to '/', with no proxy prefix.
const expectedContext = {
  assetPath: '/public/assets',
  breadcrumbs: [],
  showBreadcrumbs: true,
  breadcrumbHome: null,
  languageNavigationItems: [
    { text: 'English', lang: 'en', href: '/?lang=en', current: true },
    { text: 'Cymraeg', lang: 'cy', href: '/?lang=cy', current: false }
  ],
  locale: 'en',
  languageNavigationLabel: 'Language',
  backLinkText: 'Back',
  getAssetPath: expect.any(Function),
  navigation: [
    {
      current: false,
      text: 'Home',
      href: '/report-packaging-data'
    }
  ],
  serviceName: 'Report packaging data',
  serviceUrl: '/',
  cookiesHref: '/cookies',
  manageAccountHref: 'http://manage-waste-account.defra.gov.uk/',
  signOutHref: '/sign-out',
  isSignedIn: false
}

describe('context and cache', () => {
  beforeEach(() => {
    mockReadFileSync.mockReset()
    mockLoggerError.mockReset()
    vi.resetModules()
  })

  describe('#context', () => {
    const mockRequest = { path: '/' }

    describe('When Vite manifest file read succeeds', () => {
      let contextImport
      let contextResult

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(() => {
        // Return JSON string
        mockReadFileSync.mockReturnValue(`{
        "application.js": "javascripts/application.js",
        "stylesheets/application.scss": "stylesheets/application.css"
      }`)

        contextResult = contextImport.context(mockRequest)
      })

      test('Should provide expected context', () => {
        expect(contextResult.backLinkHref).toBeUndefined()
        expect(contextResult).toMatchObject(expectedContext)
      })

      test.each(['/', '/report-packaging-data'])(
        'Should give %s no default breadcrumb trail, as it is home',
        (path) => {
          expect(contextImport.context({ path }).breadcrumbHome).toBeNull()
        }
      )

      test('Should start the default breadcrumb trail at Home on other pages', () => {
        expect(
          contextImport.context({ path: '/about' }).breadcrumbHome
        ).toEqual({ text: 'Home', href: '/report-packaging-data' })
      })

      test('Should mark the language the user chose as current', () => {
        const items = contextImport.context({
          path: '/about',
          query: { lang: 'cy' }
        }).languageNavigationItems

        expect(items.map(({ lang, current }) => ({ lang, current }))).toEqual([
          { lang: 'en', current: false },
          { lang: 'cy', current: true }
        ])
      })

      describe('In Welsh', () => {
        let welsh

        beforeEach(() => {
          welsh = contextImport.context({
            path: '/about',
            query: { lang: 'cy' }
          })
        })

        test('Should give the page its language', () => {
          expect(welsh.locale).toBe('cy')
        })

        test('Should give the layout its Welsh text', () => {
          expect(welsh).toMatchObject({
            backLinkText: 'Yn ôl',
            languageNavigationLabel: 'Iaith',
            breadcrumbHome: { text: 'Hafan' },
            navigation: [{ text: 'Hafan' }]
          })
        })

        test("Should keep the service's links in Welsh", () => {
          expect(welsh).toMatchObject({
            serviceUrl: '/?lang=cy',
            cookiesHref: '/cookies?lang=cy',
            breadcrumbHome: { href: '/report-packaging-data?lang=cy' },
            navigation: [{ href: '/report-packaging-data?lang=cy' }]
          })
        })

        test('Should use the browser language when there is no lang query parameter', () => {
          expect(
            contextImport.context({
              path: '/',
              headers: { 'accept-language': 'cy' }
            }).locale
          ).toBe('cy')
        })
      })

      test('Should give English links no lang query parameter', () => {
        expect(contextResult).toMatchObject({
          serviceUrl: '/',
          cookiesHref: '/cookies',
          navigation: [{ href: '/report-packaging-data' }]
        })
      })

      test('Should keep English in the links when the browser language is Welsh', () => {
        expect(
          contextImport.context({
            path: '/about',
            query: { lang: 'en' },
            headers: { 'accept-language': 'cy' }
          })
        ).toMatchObject({
          locale: 'en',
          serviceUrl: '/?lang=en',
          cookiesHref: '/cookies?lang=en',
          breadcrumbHome: { href: '/report-packaging-data?lang=en' },
          navigation: [{ href: '/report-packaging-data?lang=en' }]
        })
      })

      test('Should mark the user as signed in when the session has credentials', () => {
        expect(
          contextImport.context({
            path: '/',
            yar: {
              get: (key) => (key === 'credentials' ? { token: 'x' } : undefined)
            }
          }).isSignedIn
        ).toBe(true)
      })

      describe('With valid asset path', () => {
        test('Should provide expected asset path', () => {
          expect(contextResult.getAssetPath('application.js')).toBe(
            '/public/application.js'
          )
        })
      })

      describe('With invalid asset path', () => {
        test('Should provide expected asset', () => {
          expect(contextResult.getAssetPath('an-image.png')).toBe(
            '/public/an-image.png'
          )
        })
      })

      describe('Behind a reverse proxy', () => {
        let prefixedResult

        beforeEach(() => {
          prefixedResult = contextImport.context({
            path: '/',
            headers: { 'x-forwarded-prefix': '/submit-packaging' }
          })
        })

        test('Should prefix browser-facing URLs', () => {
          expect(prefixedResult).toMatchObject({
            assetPath: '/submit-packaging/public/assets',
            serviceUrl: '/submit-packaging/',
            cookiesHref: '/submit-packaging/cookies',
            signOutHref: '/submit-packaging/sign-out',
            navigation: [{ href: '/submit-packaging/report-packaging-data' }]
          })
        })

        test('Should prefix the breadcrumb home link and language links', () => {
          const result = contextImport.context({
            path: '/about',
            headers: { 'x-forwarded-prefix': '/submit-packaging' }
          })

          expect(result.breadcrumbHome).toEqual({
            text: 'Home',
            href: '/submit-packaging/report-packaging-data'
          })
          expect(result.languageNavigationItems[1].href).toBe(
            '/submit-packaging/about?lang=cy'
          )
        })

        test('Should prefix asset paths', () => {
          expect(prefixedResult.getAssetPath('application.js')).toBe(
            '/submit-packaging/public/application.js'
          )
        })
      })
    })

    describe('When Vite manifest file read fails', () => {
      let contextImport

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(() => {
        mockReadFileSync.mockReturnValue(new Error('File not found'))

        contextImport.context(mockRequest)
      })

      test('Should log that the Vite Manifest file is not available', () => {
        expect(mockLoggerError).toHaveBeenCalledWith(
          'Vite manifest.json not found'
        )
      })
    })
  })

  describe('#context cache', () => {
    const mockRequest = { path: '/' }
    let contextResult

    describe('Vite manifest file cache', () => {
      let contextImport

      beforeAll(async () => {
        contextImport = await import('./context.js')
      })

      beforeEach(() => {
        // Return JSON string
        mockReadFileSync.mockReturnValue(`{
        "application.js": "javascripts/application.js",
        "stylesheets/application.scss": "stylesheets/application.css"
      }`)

        contextResult = contextImport.context(mockRequest)
      })

      test('Should read file', () => {
        expect(mockReadFileSync).toHaveBeenCalled()
      })

      test('Should use cache', () => {
        expect(mockReadFileSync).not.toHaveBeenCalled()
      })

      test('Should provide expected context', () => {
        expect(contextResult.backLinkHref).toBeUndefined()
        expect(contextResult).toMatchObject(expectedContext)
      })
    })
  })
})
