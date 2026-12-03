import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'

describe('Form layout caption', () => {
  let server
  let authHeaders

  beforeAll(async () => {
    server = await createTestServer()

    server.route([
      {
        method: 'GET',
        path: '/test/form-without-caption',
        handler(_request, h) {
          return h.view('demo/example-question-page', {
            pageTitle: 'Your file has 3 warnings',
            heading: 'Your file has 3 warnings'
          })
        }
      },
      {
        method: 'GET',
        path: '/test/form-legend-without-caption',
        handler(_request, h) {
          return h.view('demo/v101-confirm-period', {
            pageTitle: 'Do you want to report packaging data?',
            headingMode: 'legend',
            periodLabel: 'January to June 2026'
          })
        }
      }
    ])

    await server.initialize()
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test.each([
    '/test/form-without-caption',
    '/test/form-legend-without-caption'
  ])(
    'Should not render a caption on %s when none is provided',
    async (path) => {
      const { result, statusCode } = await server.inject({
        method: 'GET',
        url: path,
        headers: authHeaders
      })

      expect(statusCode).toBe(statusCodes.ok)

      const $ = load(result)

      expect($('[class*="govuk-caption-"]')).toHaveLength(0)
      expect($('[data-testid="app-heading-caption"]')).toHaveLength(0)
    }
  )
})
