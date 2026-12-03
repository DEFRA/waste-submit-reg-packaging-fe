import { vi } from 'vitest'

const mockReadFileSync = vi.fn()
const mockLoggerError = vi.fn()
const mockLoggerWarn = vi.fn()

vi.mock('node:fs', async () => {
  const nodeFs = await import('node:fs')

  return {
    ...nodeFs,
    readFileSync: () => mockReadFileSync()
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
        expect(contextResult).toMatchObject({
          assetPath: '/public/assets',
          breadcrumbs: [],
          showBreadcrumbs: false,
          backLinkText: 'Back',
          getAssetPath: expect.any(Function),
          navigation: [
            {
              current: false,
              text: 'Home',
              href: '/report-packaging-data'
            },
            {
              text: 'Manage account',
              href: 'http://manage-waste-account.defra.gov.uk/'
            }
          ],
          serviceName: 'Report packaging data',
          serviceUrl: '/',
          homeUrl: '/',
          cookiesHref: '/cookies',
          manageAccountHref: 'http://manage-waste-account.defra.gov.uk/',
          signOutHref: '/sign-out',
          isAuthenticated: false,
          isDevelopment: false,
          isSignedIn: false
        })
      })

      test('Should mark the user as signed in when the request is authenticated', () => {
        expect(
          contextImport.context({
            path: '/',
            auth: { isAuthenticated: true }
          }).isAuthenticated
        ).toBe(true)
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
            homeUrl: '/submit-packaging/',
            cookiesHref: '/submit-packaging/cookies',
            signOutHref: '/submit-packaging/sign-out',
            navigation: [
              { href: '/submit-packaging/report-packaging-data' },
              { href: 'http://manage-waste-account.defra.gov.uk/' }
            ]
          })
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
        expect(contextResult).toMatchObject({
          assetPath: '/public/assets',
          breadcrumbs: [],
          showBreadcrumbs: false,
          backLinkText: 'Back',
          getAssetPath: expect.any(Function),
          navigation: [
            {
              current: false,
              text: 'Home',
              href: '/report-packaging-data'
            },
            {
              text: 'Manage account',
              href: 'http://manage-waste-account.defra.gov.uk/'
            }
          ],
          serviceName: 'Report packaging data',
          serviceUrl: '/',
          homeUrl: '/',
          cookiesHref: '/cookies',
          manageAccountHref: 'http://manage-waste-account.defra.gov.uk/',
          signOutHref: '/sign-out',
          isAuthenticated: false,
          isDevelopment: false,
          isSignedIn: false
        })
      })
    })
  })
})
