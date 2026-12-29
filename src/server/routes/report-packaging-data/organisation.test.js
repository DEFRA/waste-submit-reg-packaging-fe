import { config } from '#/config/config.js'
import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import {
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
  REPORT_PACKAGING_DATA_CHECKING_FILE_PATH,
  REPORT_PACKAGING_DATA_ERROR_PATH,
  REPORT_PACKAGING_DATA_START_PATH,
  REPORT_PACKAGING_DATA_SUBMITTED_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_PATH,
  REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH
} from './paths.js'

const organisationsUrl = `${config.get('wasteOrganisationsApi.baseUrl')}/organisations`
const packagingApiUrl = config.get('wasteSubmitRegPackagingApi.baseUrl')

const ORGANISATION_ID = 'e2316c5e-d434-41da-8274-494dc0762d20'
const SUBMISSION = 'submission=019ae6a0-0000-7000-8000-000000000001'
const FILE = 'file=019ae6a0-0000-7000-8000-000000000002'

const CHECK_YOUR_ANSWERS = `${REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH}?${SUBMISSION}`

/** Every page of the journey. */
const pages = [
  REPORT_PACKAGING_DATA_PATH,
  `${REPORT_PACKAGING_DATA_START_PATH}?period=2026-H1`,
  `${REPORT_PACKAGING_DATA_UPLOAD_PATH}?period=2026-H1`,
  `${REPORT_PACKAGING_DATA_CHECKING_FILE_PATH}?${SUBMISSION}`,
  `${REPORT_PACKAGING_DATA_ERROR_PATH}?${SUBMISSION}`,
  CHECK_YOUR_ANSWERS,
  `${REPORT_PACKAGING_DATA_UPLOADED_FILE_PATH}?${SUBMISSION}&${FILE}`,
  `${REPORT_PACKAGING_DATA_SUBMITTED_PATH}?${SUBMISSION}`
]

const fetchMock = vi.fn()

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

const callsTo = (url) =>
  fetchMock.mock.calls.filter(([called]) => called.startsWith(url))

describe('#requireOrganisation', () => {
  let server
  let organisationAnswer

  /** A server whose user signs in with this orgIds claim. */
  async function serverFor(orgIds) {
    server = await createTestServer({ profile: { orgIds } })
    await server.initialize()

    return signIn(server)
  }

  beforeEach(() => {
    organisationAnswer = () => json({ organisationId: ORGANISATION_ID })
    fetchMock.mockReset()
    fetchMock.mockImplementation(async (url) =>
      url.startsWith(organisationsUrl)
        ? organisationAnswer()
        : json({ items: [] })
    )
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(async () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    await server.stop({ timeout: 0 })
  })

  test.each([
    ['has no reference number', undefined],
    ['has an empty one', ''],
    ['has more than one', '165282,110000']
  ])(
    'Should show the error page on every page when the token %s, and ask nothing',
    async (_, orgIds) => {
      const headers = await serverFor(orgIds)

      for (const url of pages) {
        const { statusCode, result } = await server.inject({ url, headers })

        expect(statusCode, url).toBe(403)
        expect(result).toContain('Forbidden')
      }
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  test('Should show the error page on every page when no organisation has the number, and not call the packaging API', async () => {
    organisationAnswer = () => new Response(null, { status: 404 })
    const headers = await serverFor('999999')

    for (const url of pages) {
      const { statusCode, result } = await server.inject({ url, headers })

      expect(statusCode, url).toBe(403)
      expect(result).toContain('Forbidden')
    }
    expect(callsTo(packagingApiUrl)).toHaveLength(0)
  })

  test('Should not submit for a user with no organisation', async () => {
    const headers = await serverFor(undefined)
    const page = await server.inject({ url: '/cookies', headers })
    const crumb = /name="crumb" value="([^"]+)"/.exec(page.result)[1]

    const { statusCode } = await server.inject({
      method: 'POST',
      url: CHECK_YOUR_ANSWERS,
      headers: { cookie: `${headers.cookie}; crumb=${crumb}` },
      payload: { crumb, file: FILE.split('=')[1] }
    })

    expect(statusCode).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('Should show the service problem page when the lookup is down, and not call the packaging API', async () => {
    organisationAnswer = () => {
      throw new TypeError('fetch failed')
    }
    const headers = await serverFor('165282')

    const { statusCode } = await server.inject({ url: pages[0], headers })

    expect(statusCode).toBe(503)
    expect(callsTo(packagingApiUrl)).toHaveLength(0)
  })

  test.each(['165282', ' 165282 ', '165282,165282'])(
    'Should look up the one organisation in "%s"',
    async (orgIds) => {
      const headers = await serverFor(orgIds)

      const { statusCode } = await server.inject({ url: pages[0], headers })

      expect(statusCode).toBe(200)
      expect(callsTo(organisationsUrl).map(([url]) => url)).toEqual([
        `${organisationsUrl}/165282`
      ])
    }
  )

  test('Should keep an organisation for a minute, then ask again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const headers = await serverFor('165282')
    const lookups = async () => {
      await server.inject({ url: pages[0], headers })
      return callsTo(organisationsUrl).length
    }

    expect(await lookups()).toBe(1)
    vi.advanceTimersByTime(59_000)
    expect(await lookups()).toBe(1)
    vi.advanceTimersByTime(2_000)
    expect(await lookups()).toBe(2)
  })

  test('Should not keep "no such organisation", so one added since is found', async () => {
    organisationAnswer = () => new Response(null, { status: 404 })
    const headers = await serverFor('165282')
    expect((await server.inject({ url: pages[0], headers })).statusCode).toBe(
      403
    )

    organisationAnswer = () => json({ organisationId: ORGANISATION_ID })

    expect((await server.inject({ url: pages[0], headers })).statusCode).toBe(
      200
    )
  })
})
