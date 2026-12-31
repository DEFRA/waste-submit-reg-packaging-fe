import { load } from 'cheerio'

import { createTestServer, signIn } from '#/test-helpers/auth-helper.js'
import { statusCodes } from '#/server/common/constants/status-codes.js'
import { config } from '#/config/config.js'
import {
  CHECKING_FILE_REFRESH_SECONDS,
  PACKAGING_FILE_MAX_BYTES,
  PACKAGING_FILE_MIME_TYPES,
  reportPackagingDataStartController
} from './controller.js'
import { dataCollectionPeriods } from './data-collection-periods.js'

/** The organisation the signed-in user's reference number (test-helpers/auth-helper.js) is found to be. */
const ORGANISATION_ID = 'e2316c5e-d434-41da-8274-494dc0762d20'
const organisationUrl = `${config.get('wasteOrganisationsApi.baseUrl')}/organisations/165282`

const apiUrl = config.get('wasteSubmitRegPackagingApi.baseUrl')
const uploaderUrl = config.get('cdpUploader.url')
const tilesUrl = `${apiUrl}/submission-periods/packaging-tiles?submitterType=DirectProducer&producerSize=Large`
const startUploadUrl = `${apiUrl}/packaging/submissions/file-uploads`
const findSubmissionUrl = `${apiUrl}/packaging/submissions?organisationId=${ORGANISATION_ID}&submissionPeriodId=7`
const initiateUrl = `${uploaderUrl}/initiate`
const uploadStatusUrl = `${uploaderUrl}/status/upload-1`

const SUBMISSION_ID = '019ae6a0-0000-7000-8000-000000000001'
const FILE_ID = '019ae6a0-0000-7000-8000-000000000002'
const CALLBACK_PATH = `/packaging/file-uploads/${FILE_ID}/scan-result/a-secret-token`
const submissionUrl = `${apiUrl}/packaging/submissions/${SUBMISSION_ID}`
const fileSentUrl = `${submissionUrl}/file-sent`
const UPLOAD_URL = `${uploaderUrl}/upload-and-scan/upload-1`

/** The pages about that submission, as their addresses name it. The backend says which period it is for. */
const SUBMISSION_QUERY = `submission=${SUBMISSION_ID}`

/** The signed-in user in tests (test-helpers/auth-helper.js). */
const USER_ID = '00000000-0000-4000-8000-000000000001'

/**
 * A packaging submission, as the backend returns it while or after a file is uploaded. `latestFile`
 * is the upload a file was last sent for: null when none has been.
 */
function submission({
  nextStep = 'AwaitFileCheck',
  latestFile = { id: FILE_ID, status: 'Uploading', rejectionCode: null },
  submissionPeriodId = 7
} = {}) {
  return {
    id: SUBMISSION_ID,
    // The id of the tile the submission is for: tile() gives the same one.
    submissionPeriodId,
    status: 'InProgress',
    nextStep,
    cycle: {
      cycleNumber: 1,
      latestFile
    }
  }
}

/** A packaging submission period tile, as the backend returns it for a large direct producer. */
function tile({
  code = '2026-H1',
  isOpen = true,
  id = 7,
  name = 'A name'
} = {}) {
  return {
    id,
    name,
    year: 2026,
    openingDate: '2026-07-01T00:00:00+01:00',
    deadlineDate: '2026-10-01T23:59:00+01:00',
    isOpen,
    dataCollectionPeriods: [
      {
        code,
        shortCode: code.split('-')[1],
        description: 'A description',
        startDate: '2026-01-01',
        endDate: '2026-06-30',
        producerSize: 'Large'
      }
    ]
  }
}

// The pages ask the backend and the CDP uploader, so the tests stand in for both.
// Unless a test says otherwise, the backend offers one open period, 2026 H1, starts an upload when
// asked, and says the file is still being checked; the uploader gives somewhere to post the file.
const fetchMock = vi.fn()

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

function backendReturns(
  tiles,
  {
    packagingSubmission = submission(),
    // The organisation's submission for the period, as the list of periods asks: none yet.
    foundSubmission = null,
    uploadUrl = UPLOAD_URL,
    // What the uploader says of an upload it has received, with its file still being scanned.
    uploadStatus = {
      uploadStatus: 'pending',
      form: { file: { fileStatus: 'pending' } }
    }
  } = {}
) {
  fetchMock.mockImplementation(async (url) => {
    switch (url) {
      case startUploadUrl:
        return json({
          packagingSubmissionId: SUBMISSION_ID,
          fileId: FILE_ID,
          callbackPath: CALLBACK_PATH
        })
      case initiateUrl:
        return json(
          {
            uploadId: 'upload-1',
            uploadUrl,
            statusUrl: uploadStatusUrl
          },
          201
        )
      case uploadStatusUrl:
        return json(uploadStatus)
      case findSubmissionUrl:
        return foundSubmission
          ? json(foundSubmission)
          : json({ errorCode: 'packaging.not_started' }, 404)
      case submissionUrl:
      case fileSentUrl:
        return json(packagingSubmission)
      default:
        return json({ items: tiles })
    }
  })
}

/**
 * The backend's answers for a packaging submission it doesn't have for the user: none with that
 * id, or another organisation's. A page shows both as "Page not found".
 */
const NO_SUCH_SUBMISSION = [
  [
    'is not one the backend has',
    () => json({ errorCode: 'packaging.not_found' }, statusCodes.notFound)
  ],
  [
    "is another organisation's",
    () =>
      json(
        { errorCode: 'packaging.not_your_organisation' },
        statusCodes.forbidden
      )
  ]
]

/** The calls made to one URL, as `[url, options]` pairs. */
function callsTo(url) {
  return fetchMock.mock.calls.filter(([calledUrl]) => calledUrl === url)
}

beforeEach(() => {
  // The organisation lookup is answered apart from fetchMock, which is the packaging API and the
  // uploader. organisation.test.js covers the lookup.
  vi.stubGlobal('fetch', async (url, options) =>
    url === organisationUrl
      ? json({ organisationId: ORGANISATION_ID })
      : fetchMock(url, options)
  )
  fetchMock.mockReset()
  backendReturns([tile()])
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('#reportPackagingDataController', () => {
  let server
  let authHeaders

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
    authHeaders = await signIn(server)
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  // All of the page's text comes from the locale files, so it is all in the page's language, and
  // <html lang> says so for the whole page.
  test('Should show the page in Welsh, marking text whose Welsh is awaited', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data?lang=cy',
      headers: authHeaders
    })

    const $ = load(result)
    expect($('html').attr('lang')).toBe('cy')
    expect($('main').attr('lang')).toBeUndefined()
    expect($('h1').text().trim()).toBe('Report packaging data (welsh)')
    expect(
      $('thead th')
        .map((_, cell) => $(cell).text().trim())
        .get()
    ).toEqual([
      'Reporting period (welsh)',
      'Deadline (welsh)',
      'Statws',
      'Action (welsh)'
    ])
    expect($('tbody td').first().text()).toContain(
      'January to June (H1) (welsh)'
    )
    expect($('tbody td').eq(1).text().trim()).toBe('1 Hydref 2026')
    expect($('tbody .govuk-tag').text().trim()).toBe('Not started (welsh)')
    expect($('[data-testid="report-now-2026-H1"]').text()).toBe(
      'Report now (welsh) for January to June (H1) 2026 (welsh) (welsh)'
    )
    expect($('[data-testid="report-now-2026-H1"]').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1&lang=cy'
    )
  })

  test('Should show the data collection periods a producer can report for', async () => {
    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)

    const $ = load(result)
    expect($('head > title').text()).toBe(
      'Report packaging data - Report packaging data - GOV.UK'
    )
    expect($('h1').text().trim()).toBe('Report packaging data')
    expect(result).toContain('govuk-phase-banner')
    expect(result).toContain('Beta')

    const table = $('[data-testid="data-collection-periods"]')
    expect(
      table
        .find('thead th')
        .map((_, th) => $(th).text().trim())
        .get()
    ).toEqual(['Reporting period', 'Deadline', 'Status', 'Action'])

    const rows = table.find('tbody tr')
    expect(rows).toHaveLength(1)

    const cells = rows
      .first()
      .find('th, td')
      .map((_, cell) => $(cell).text().replaceAll(/\s+/g, ' ').trim())
      .get()
    expect(cells).toEqual([
      '2026January to June (H1)',
      '1 October 2026',
      'Not started',
      'Report now for January to June (H1) 2026'
    ])
  })

  test.each([
    ['InProgress', 'In progress', 'Report now for January to June (H1) 2026'],
    [
      'SubmittedToRegulator',
      'Submitted',
      'View submission for January to June (H1) 2026'
    ],
    [
      'AcceptedByRegulator',
      'Accepted by regulator',
      'Report now for January to June (H1) 2026'
    ],
    [
      'RejectedByRegulator',
      'Rejected by regulator',
      'Report now for January to June (H1) 2026'
    ]
  ])(
    "Should show the status of the organisation's submission for the period: %s",
    async (status, tag, action) => {
      backendReturns([tile()], {
        foundSubmission: { ...submission(), status }
      })

      const { result } = await server.inject({
        method: 'GET',
        url: '/report-packaging-data',
        headers: authHeaders
      })

      const $ = load(result)
      const cells = $('[data-testid="data-collection-periods"] tbody tr')
        .first()
        .find('td')
        .map((_, cell) => $(cell).text().replaceAll(/\s+/g, ' ').trim())
        .get()
      expect(cells.slice(2)).toEqual([tag, action])

      const [, options] = callsTo(findSubmissionUrl)[0]
      expect(options.headers['X-User-Id']).toBe(USER_ID)
      expect(options.headers['X-Organisation-Id']).toBe(ORGANISATION_ID)
    }
  )

  test('Should link a submitted period to what was submitted', async () => {
    backendReturns([tile()], {
      foundSubmission: { ...submission(), status: 'SubmittedToRegulator' }
    })

    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    expect(
      load(result)('[data-testid="report-now-2026-H1"]').attr('href')
    ).toBe(`/report-packaging-data/upload-success?${SUBMISSION_QUERY}`)
  })

  test('Should show a period the backend does not offer as not started, without asking for a submission', async () => {
    backendReturns([])

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(
      load(result)('[data-testid="data-collection-periods"] .govuk-tag')
        .text()
        .trim()
    ).toBe('Not started')
    expect(callsTo(findSubmissionUrl)).toHaveLength(0)
  })

  test('Should link the 2026 H1 option to the start page for that period', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    const $ = load(result)
    expect($('[data-testid="report-now-2026-H1"]').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1'
    )
  })

  test('Should show Home in the service navigation, with Sign out in the header', async () => {
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers: authHeaders
    })

    const $ = load(result)
    const links = $('.govuk-service-navigation__item a')
      .map((_, a) => ({ text: $(a).text().trim(), href: $(a).attr('href') }))
      .get()

    expect(links).toEqual([{ text: 'Home', href: '/report-packaging-data' }])
    expect($('.app-header__nav-link').text()).toContain('Sign out')
    expect($('.app-header a[href="/sign-out"]').length).toBe(1)
    expect(result).not.toContain('Manage account')
  })

  test('Should prefix the links with the forwarded prefix', async () => {
    const headers = {
      ...authHeaders,
      'x-forwarded-prefix': '/submit-packaging'
    }
    const { result } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data',
      headers
    })

    const $ = load(result)
    expect($('[data-testid="report-now-2026-H1"]').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/start?period=2026-H1'
    )
  })

  test('Should escape the period text it shows', async () => {
    // The period's text is looked up by its id, so the id is what reaches the page: with no text
    // for it, translate gives back the key, which holds the id.
    dataCollectionPeriods.push({
      id: '2099-"><img src=x onerror="alert(1)"><b>',
      year: 2099,
      deadline: '2099-10-01'
    })

    try {
      const { result } = await server.inject({
        method: 'GET',
        url: '/report-packaging-data',
        headers: authHeaders
      })
      const $ = load(result)

      expect($('[data-testid="data-collection-periods"] img')).toHaveLength(0)
      expect($('[data-testid="data-collection-periods"] tbody b')).toHaveLength(
        0
      )
      expect(
        $('[data-testid="data-collection-periods"] tbody').text()
      ).toContain('<img src=x onerror="alert(1)">')
    } finally {
      dataCollectionPeriods.pop()
    }
  })

  test('Should send a signed-out user to sign in', async () => {
    const { statusCode, headers } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data'
    })

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/signin-oidc')
  })
})

describe('#reportPackagingDataStartController', () => {
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function getPage(url, headers) {
    const response = await server.inject({ method: 'GET', url, headers })

    return { ...response, $: load(response.result) }
  }

  test('Should show the start page for the chosen period', async () => {
    const { statusCode, $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect($('html').attr('lang')).toBe('en')
    expect($('head > title').text()).toBe(
      'Report packaging data - Report packaging data - GOV.UK'
    )
    expect($('[data-testid="app-heading-title"]').text().trim()).toBe(
      'Report packaging data'
    )
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June (H1) 2026'
    )
    expect(
      $('[data-testid="app-heading"]')
        .children()
        .first()
        .is('[data-testid="app-heading-caption"]')
    ).toBe(true)
    expect($('.govuk-phase-banner').length).toBe(1)
    expect(
      $('[data-testid="app-page-body"] h2')
        .map((_, h2) => $(h2).text().trim())
        .get()
    ).toEqual(['Before you start', 'Using an AI assistant'])
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'Read the guidance on:'
    )
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'You’re still responsible for making sure your data is accurate'
    )
  })

  test("Should ask the backend for a large direct producer's periods, with this frontend's API key", async () => {
    await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe(tilesUrl)
    expect(options.headers.Authorization).toMatch(/^Basic /)
  })

  test("Should take the period's text from the locale files, never from the backend", async () => {
    backendReturns([tile({ name: 'Text from the database' })])

    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June (H1) 2026'
    )
    expect($.html()).not.toContain('Text from the database')
    expect($.html()).not.toContain('A description')
  })

  test('Should link to the guidance in new tabs', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const links = $('[data-testid="guidance-links"] a')
      .map((_, a) => ({
        text: $(a).text().trim(),
        href: $(a).attr('href'),
        target: $(a).attr('target'),
        rel: $(a).attr('rel')
      }))
      .get()

    expect(links).toEqual([
      {
        text: 'Extended producer responsibility for packaging guidance (opens in a new tab)',
        href: 'https://www.gov.uk/government/collections/extended-producer-responsibility-for-packaging',
        target: '_blank',
        rel: 'noreferrer noopener'
      },
      {
        text: 'how to build a CSV file to report your packaging data (opens in a new tab)',
        href: 'https://www.gov.uk/guidance/prepare-your-packaging-data-file',
        target: '_blank',
        rel: 'noreferrer noopener'
      },
      {
        text: 'the Producer Responsibility Obligations (Packaging and Packaging Waste) Regulations 2024 (opens in a new tab)',
        href: 'https://www.legislation.gov.uk/uksi/2024/1332/contents',
        target: '_blank',
        rel: 'noreferrer noopener'
      }
    ])
  })

  test('Should have a Start now button to the next page of the journey', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const startNow = $('[data-testid="start-now"]')
    expect(startNow.text().trim()).toBe('Start now')
    expect(startNow.hasClass('govuk-button--start')).toBe(true)
    expect(startNow.attr('href')).toBe(
      '/report-packaging-data/packaging-report-upload?period=2026-H1'
    )
  })

  test('Should show breadcrumbs back to the list of periods', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const crumbs = $('.govuk-breadcrumbs__list-item')
      .map((_, item) => ({
        text: $(item).text().trim(),
        href: $(item).find('a').attr('href')
      }))
      .get()

    expect(crumbs).toEqual([
      { text: 'Packaging EPR', href: '/report-packaging-data' },
      { text: 'Report packaging data', href: undefined }
    ])
  })

  test('Should offer the page in Cymraeg, keeping the period', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    const items = $('.govuk-language-navigation__list-item')
      .map((_, item) => ({
        text: $(item).text().trim(),
        href: $(item).find('a').attr('href'),
        lang: $(item).children().first().attr('lang')
      }))
      .get()

    expect(items).toEqual([
      { text: 'English', href: undefined, lang: 'en' },
      {
        text: 'Cymraeg',
        href: '/report-packaging-data/start?period=2026-H1&lang=cy',
        lang: 'cy'
      }
    ])
  })

  test('Should show the page in Welsh, marking text whose Welsh is awaited', async () => {
    const { statusCode, $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1&lang=cy',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.ok)
    expect($('html').attr('lang')).toBe('cy')
    expect($('head > title').text()).toBe(
      'Rhoi gwybod am ddata pecynwaith - Report packaging data (welsh) - GOV.UK'
    )
    expect($('[data-testid="app-heading-title"]').text().trim()).toBe(
      'Rhoi gwybod am ddata pecynwaith'
    )
    expect($('[data-testid="app-page-body"] h2').first().text().trim()).toBe(
      'Cyn ichi ddechrau'
    )
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'Darllenwch y canllawiau ar y canlynol:'
    )
    expect($('[data-testid="start-now"]').text().trim()).toBe('Dechrau nawr')
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June (H1) 2026 (welsh)'
    )
    expect($('[data-testid="app-page-body"] h2').last().text().trim()).toBe(
      'Using an AI assistant (welsh)'
    )
    expect($('.govuk-breadcrumbs__link').text().trim()).toBe(
      'Packaging EPR (welsh)'
    )
    expect($('[data-testid="guidance-links"] a').first().text().trim()).toBe(
      'Extended producer responsibility for packaging guidance (opens in a new tab) (welsh)'
    )
    expect($('.govuk-language-navigation__link').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1&lang=en'
    )
    expect($('.govuk-language-navigation').attr('aria-label')).toBe('Iaith')
    // The GOV.UK components' own labels, which default to English
    expect($('.govuk-breadcrumbs').attr('aria-label')).toBe(
      'Breadcrumb (welsh)'
    )
    expect($('section.govuk-service-navigation').attr('aria-label')).toBe(
      'Service information (welsh)'
    )
    expect($('.govuk-service-navigation__wrapper').attr('aria-label')).toBe(
      'Menu (welsh)'
    )
    expect($('.govuk-skip-link').text().trim()).toBe("Neidio i'r prif gynnwys")
    expect($('.govuk-footer__inline-list').text()).toContain('Preifatrwydd')
  })

  test('Should keep Welsh in the links to the next page, the breadcrumb and the service', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1&lang=cy',
      await signIn(server)
    )

    expect($('[data-testid="start-now"]').attr('href')).toBe(
      '/report-packaging-data/packaging-report-upload?period=2026-H1&lang=cy'
    )
    expect($('.govuk-breadcrumbs__link').attr('href')).toBe(
      '/report-packaging-data?lang=cy'
    )
    expect($('.govuk-service-navigation__service-name a').attr('href')).toBe(
      '/?lang=cy'
    )
  })

  // The language is carried in the address, as in the regulators' and obligations services, not
  // remembered in the session (SUB-450).
  test('Should show English when the address has no lang, after a page in Welsh', async () => {
    const headers = await signIn(server)
    await getPage(
      '/report-packaging-data/start?period=2026-H1&lang=cy',
      headers
    )

    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      headers
    )

    expect($('html').attr('lang')).toBe('en')
    expect($('[data-testid="start-now"]').text().trim()).toBe('Start now')
  })

  // A browser in Welsh gets Welsh with no lang. English chosen with the toggle must then be carried
  // in the links, or the next page falls back to the browser's Welsh.
  test('Should keep English in the links for a browser whose language is Welsh', async () => {
    const { $ } = await getPage(
      '/report-packaging-data/start?period=2026-H1&lang=en',
      { ...(await signIn(server)), 'accept-language': 'cy' }
    )

    expect($('html').attr('lang')).toBe('en')
    expect($('[data-testid="start-now"]').attr('href')).toBe(
      '/report-packaging-data/packaging-report-upload?period=2026-H1&lang=en'
    )
    expect($('.govuk-breadcrumbs__link').attr('href')).toBe(
      '/report-packaging-data?lang=en'
    )
  })

  test('Should show Welsh to a browser whose language is Welsh', async () => {
    const { $ } = await getPage('/report-packaging-data/start?period=2026-H1', {
      ...(await signIn(server)),
      'accept-language': 'cy-GB,cy;q=0.9'
    })

    expect($('html').attr('lang')).toBe('cy')
    expect($('[data-testid="start-now"]').text().trim()).toBe('Dechrau nawr')
  })

  test('Should prefix the links with the forwarded prefix', async () => {
    const { $ } = await getPage('/report-packaging-data/start?period=2026-H1', {
      ...(await signIn(server)),
      'x-forwarded-prefix': '/submit-packaging'
    })

    expect($('[data-testid="start-now"]').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/packaging-report-upload?period=2026-H1'
    )
    expect($('.govuk-language-navigation__link').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/start?period=2026-H1&lang=cy'
    )
    expect($('.govuk-breadcrumbs__link').attr('href')).toBe(
      '/submit-packaging/report-packaging-data'
    )
  })

  test.each([
    ['no period', '/report-packaging-data/start'],
    ['an empty period', '/report-packaging-data/start?period='],
    [
      'a period given twice',
      '/report-packaging-data/start?period=2026-H1&period=2026-H1'
    ],
    ['a period that is not a code', '/report-packaging-data/start?period=abc'],
    [
      'a period that is markup',
      '/report-packaging-data/start?period=%3Cscript%3E'
    ],
    [
      'a code the locale files have no text for',
      '/report-packaging-data/start?period=2099-H1'
    ]
  ])(
    'Should show page not found for %s, without asking the backend',
    async (_, url) => {
      const { result, statusCode } = await getPage(url, await signIn(server))

      expect(statusCode).toBe(statusCodes.notFound)
      expect(result).toContain('Page not found')
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  test.each([
    ['is not open yet', [tile({ isOpen: false })]],
    ['is not offered to this submitter', [tile({ code: '2025-H2' })]],
    ['is not offered because the backend has no periods', []]
  ])('Should show page not found for a period that %s', async (_, tiles) => {
    backendReturns(tiles)

    const { result, statusCode } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toContain('Page not found')
    // The language links keep the query string, so check the page content only.
    expect(load(result)('main').text()).not.toContain('2026-H1')
  })

  test('Should show the service problem page when the backend cannot be reached', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const { result, statusCode } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.serviceUnavailable)
    expect(result).toContain('Sorry, there is a problem with the service')
  })

  test('Should show the something went wrong page when the backend refuses our API key', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    const { statusCode } = await getPage(
      '/report-packaging-data/start?period=2026-H1',
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.internalServerError)
  })

  test.each([
    ['an unknown period', '/report-packaging-data/start?period=2099-H1'],
    ['no period', '/report-packaging-data/start']
  ])('Should show page not found for %s', async (_, url) => {
    const { result, statusCode } = await getPage(url, await signIn(server))

    expect(statusCode).toBe(statusCodes.notFound)
    expect(result).toContain('Page not found')
  })
})

describe('#reportPackagingDataStartController session', () => {
  // The period is in the address of every page of the journey, so the session needn't hold it.
  test('Should keep nothing in the session', () => {
    const query = { period: '2026-H1' }
    const session = {}
    const request = {
      query,
      // The route's checks have passed, and hand the handler the period.
      pre: {
        dataPeriod: {
          id: query.period,
          textKey: `reportPackagingData.periods.${query.period}`
        }
      },
      path: '/report-packaging-data/start',
      url: new URL(
        `http://localhost/report-packaging-data/start?${new URLSearchParams(query)}`
      ),
      headers: {},
      yar: {
        get: (key) => session[key],
        set: (key, value) => {
          session[key] = value
        }
      }
    }

    reportPackagingDataStartController.handler(request, { view: () => null })

    expect(session).toEqual({})
  })
})

describe('#reportPackagingDataUploadController', () => {
  const uploadPage =
    '/report-packaging-data/packaging-report-upload?period=2026-H1'
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function getPage(url, headers) {
    const response = await server.inject({ method: 'GET', url, headers })

    return { ...response, $: load(response.result) }
  }

  test('Should show the upload page for the chosen period', async () => {
    const { statusCode, $ } = await getPage(uploadPage, await signIn(server))

    expect(statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toContain('Upload packaging data')
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June (H1) 2026'
    )
    expect($('h1').text().trim()).toBe('Upload packaging data')
    expect($('label[for="packaging-report-file"]').text().trim()).toBe(
      'Choose packaging data file'
    )
    expect($('main form button[type="submit"]').text().trim()).toBe('Upload')
    expect($('.govuk-error-summary')).toHaveLength(0)
    expect($('.govuk-back-link').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1'
    )
  })

  test('Should post the file straight to the CDP uploader, as a file named "file"', async () => {
    const { $ } = await getPage(uploadPage, await signIn(server))

    const form = $('main form')
    expect(form.attr('action')).toBe(UPLOAD_URL)
    expect(form.attr('method')).toBe('post')
    expect(form.attr('enctype')).toBe('multipart/form-data')

    const file = $('main form input[type="file"]')
    expect(file).toHaveLength(1)
    expect(file.attr('name')).toBe('file')
    expect(file.attr('accept')).toBe('.csv')
  })

  test('Should offer the improved file upload, around a file input that works without JavaScript', async () => {
    const { $ } = await getPage(uploadPage, await signIn(server))

    const upload = $('main form [data-module="govuk-file-upload"]')
    expect(upload.attr('data-i18n.choose-files-button')).toBe('Choose CSV file')
    expect(upload.attr('data-i18n.drop-instruction')).toBe('or drop CSV file')
    expect(upload.attr('data-i18n.no-file-chosen')).toBe('No file chosen')
    expect(upload.attr('data-i18n.entered-drop-zone')).toBe('Entered drop zone')
    expect(upload.attr('data-i18n.left-drop-zone')).toBe('Left drop zone')

    const file = upload.find('input[type="file"]')
    expect(file.attr('id')).toBe('packaging-report-file')
    expect(file.attr('hidden')).toBeUndefined()
  })

  test('Should not send the uploader our CSRF token', async () => {
    const { $ } = await getPage(uploadPage, await signIn(server))

    expect($('main form input[name="crumb"]')).toHaveLength(0)
  })

  test("Should use the path the uploader gives in CDP, where it is on this service's own host", async () => {
    backendReturns([tile()], { uploadUrl: '/upload-and-scan/upload-1' })

    const { $ } = await getPage(uploadPage, await signIn(server))

    expect($('main form').attr('action')).toBe('/upload-and-scan/upload-1')
  })

  test('Should link to the CSV format guidance in a new tab', async () => {
    const { $ } = await getPage(uploadPage, await signIn(server))

    const link = $('main form p a')
    expect(link.text().trim()).toBe(
      'CSV (comma-separated values) format (opens in a new tab)'
    )
    expect(link.attr('href')).toBe(
      'https://www.gov.uk/guidance/report-packaging-data-create-your-reporting-file'
    )
    expect(link.attr('target')).toBe('_blank')
    expect(link.attr('rel')).toBe('noreferrer noopener')
  })

  test("Should start the upload with the backend, for the signed-in user and the period's submission period", async () => {
    backendReturns([tile({ id: 7 })])

    await getPage(uploadPage, await signIn(server))

    const calls = callsTo(startUploadUrl)
    expect(calls).toHaveLength(1)
    const [, options] = calls[0]
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({
      organisationId: ORGANISATION_ID,
      submissionPeriodId: 7
    })
    expect(options.headers).toMatchObject({
      'X-User-Id': USER_ID,
      'X-User-Type': 'Producer',
      'X-Organisation-Id': ORGANISATION_ID,
      'Content-Type': 'application/json'
    })
    expect(options.headers.Authorization).toMatch(/^Basic /)
  })

  test('Should ask the uploader for somewhere to post the file, with where to go next and where to report', async () => {
    await getPage(uploadPage, await signIn(server))

    const calls = callsTo(initiateUrl)
    expect(calls).toHaveLength(1)
    const [, options] = calls[0]
    expect(options.method).toBe('POST')
    const body = JSON.parse(options.body)
    // Its own reference for this upload: sent back to the backend with the result, and in the
    // address of the "checking" page, so that page knows which upload it is waiting for. The
    // address also names the submission and the file, so the page needs no session.
    const { uploadReference } = body.metadata
    expect(uploadReference).toMatch(/^[0-9a-f-]{36}$/)
    expect(body).toEqual({
      redirect: `/report-packaging-data/checking-packaging-data-file?${SUBMISSION_QUERY}&file=${FILE_ID}&upload=${uploadReference}`,
      callback: `${apiUrl}${CALLBACK_PATH}`,
      metadata: { uploadReference },
      s3Bucket: config.get('cdpUploader.bucket'),
      mimeTypes: PACKAGING_FILE_MIME_TYPES,
      maxFileSize: PACKAGING_FILE_MAX_BYTES
    })
    // The uploader takes no API key, and ours for the backend must not be sent to it.
    expect(options.headers.Authorization).toBeUndefined()
  })

  test('Should make a new reference each time the page is shown', async () => {
    const headers = await signIn(server)
    await getPage(uploadPage, headers)
    await getPage(uploadPage, headers)

    const [first, second] = callsTo(initiateUrl).map(
      ([, options]) => JSON.parse(options.body).metadata.uploadReference
    )
    expect(first).not.toBe(second)
  })

  test('Should keep the callback path, which holds a secret, out of the page', async () => {
    const { result } = await getPage(uploadPage, await signIn(server))

    expect(result).not.toContain('a-secret-token')
    expect(result).not.toContain('scan-result')
  })

  test('Should prefix the links with the forwarded prefix', async () => {
    const { $ } = await getPage(uploadPage, {
      ...(await signIn(server)),
      'x-forwarded-prefix': '/submit-packaging'
    })

    expect($('.govuk-back-link').attr('href')).toBe(
      '/submit-packaging/report-packaging-data/start?period=2026-H1'
    )
    expect(
      JSON.parse(callsTo(initiateUrl)[0][1].body).redirect.split('?')[0]
    ).toBe(
      '/submit-packaging/report-packaging-data/checking-packaging-data-file'
    )
  })

  test('Should show the page in Welsh, marking text whose Welsh is awaited', async () => {
    const { $ } = await getPage(`${uploadPage}&lang=cy`, await signIn(server))

    expect($('html').attr('lang')).toBe('cy')
    expect($('h1').text().trim()).toBe('Upload packaging data (welsh)')
    expect($('main form button[type="submit"]').text().trim()).toBe(
      'Upload (welsh)'
    )
  })

  test.each([
    ['no period', '/report-packaging-data/packaging-report-upload'],
    [
      'a period that is not a code',
      '/report-packaging-data/packaging-report-upload?period=abc'
    ]
  ])(
    'Should show page not found for %s, without asking the backend',
    async (_, url) => {
      const { statusCode } = await getPage(url, await signIn(server))

      expect(statusCode).toBe(statusCodes.notFound)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  test('Should show page not found for a period that is not open, without starting an upload', async () => {
    backendReturns([tile({ isOpen: false })])

    const { statusCode } = await getPage(uploadPage, await signIn(server))

    expect(statusCode).toBe(statusCodes.notFound)
    expect(callsTo(startUploadUrl)).toHaveLength(0)
    expect(callsTo(initiateUrl)).toHaveLength(0)
  })

  test('Should show the service problem page when the uploader cannot be reached', async () => {
    const reachable = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) => {
      if (url === initiateUrl) {
        throw new TypeError('fetch failed')
      }
      return reachable(url, options)
    })

    const { result, statusCode } = await getPage(
      uploadPage,
      await signIn(server)
    )

    expect(statusCode).toBe(statusCodes.serviceUnavailable)
    expect(result).toContain('Sorry, there is a problem with the service')
  })

  test('Should send the user to wait when a file is already being uploaded, without starting another', async () => {
    const answering = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) =>
      url === startUploadUrl
        ? json(
            {
              errorCode: 'packaging.upload_in_progress',
              packagingSubmissionId: SUBMISSION_ID
            },
            409
          )
        : answering(url, options)
    )
    const headers = await signIn(server)

    const response = await getPage(uploadPage, headers)

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      `/report-packaging-data/checking-packaging-data-file?${SUBMISSION_QUERY}`
    )
    expect(callsTo(initiateUrl)).toHaveLength(0)

    // The page it is sent to waits for that file, which this session didn't send: it only reads.
    const waiting = await getPage(response.headers.location, headers)
    expect(waiting.statusCode).toBe(statusCodes.ok)
    expect(callsTo(submissionUrl)).toHaveLength(1)
    expect(callsTo(fileSentUrl)).toHaveLength(0)
    expect(callsTo(uploadStatusUrl)).toHaveLength(0)
  })

  test('Should show the submitted page when the period has already been submitted, without starting an upload', async () => {
    const answering = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) =>
      url === startUploadUrl
        ? json(
            {
              errorCode: 'packaging.upload_not_allowed',
              packagingSubmissionId: SUBMISSION_ID
            },
            409
          )
        : answering(url, options)
    )

    const response = await getPage(uploadPage, await signIn(server))

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      `/report-packaging-data/upload-success?${SUBMISSION_QUERY}`
    )
    expect(callsTo(initiateUrl)).toHaveLength(0)
  })

  test('Should send the user back to their own waiting page when the file being uploaded is the one they sent', async () => {
    // Back from the "checking" page while it waits: the result that comes is theirs to be told.
    const headers = await signIn(server)
    await getPage(uploadPage, headers)
    const ownCheckingPage = JSON.parse(
      callsTo(initiateUrl).at(-1)[1].body
    ).redirect
    await getPage(ownCheckingPage, headers)
    const answering = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) =>
      url === startUploadUrl
        ? json(
            {
              errorCode: 'packaging.upload_in_progress',
              packagingSubmissionId: SUBMISSION_ID
            },
            409
          )
        : answering(url, options)
    )

    const response = await getPage(uploadPage, headers)

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(ownCheckingPage)
  })

  test('Should show the something went wrong page when the backend refuses the upload', async () => {
    const answering = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) =>
      url === startUploadUrl
        ? json({ errorCode: 'packaging.upload_not_allowed' }, 409)
        : answering(url, options)
    )

    const { statusCode } = await getPage(uploadPage, await signIn(server))

    expect(statusCode).toBe(statusCodes.internalServerError)
    expect(callsTo(initiateUrl)).toHaveLength(0)
  })
})

describe('#reportPackagingDataCheckingFileController', () => {
  const uploadPage =
    '/report-packaging-data/packaging-report-upload?period=2026-H1'
  const checkingPage = '/report-packaging-data/checking-packaging-data-file'
  /** The checking page as the upload page sends a user to it while somebody else's file is checked. */
  const othersCheckingPage = `${checkingPage}?${SUBMISSION_QUERY}`
  const checkYourAnswers = `/report-packaging-data/check-and-submit?${SUBMISSION_QUERY}`
  const OTHER_UPLOAD = '11111111-2222-4333-8444-555555555555'
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function getPage(url, headers) {
    const response = await server.inject({ method: 'GET', url, headers })

    return { ...response, $: load(response.result) }
  }

  /** A signed-in user who has been shown the upload page, so an upload has started. */
  async function userWhoStartedAnUpload() {
    const headers = await signIn(server)
    await getPage(uploadPage, headers)

    return headers
  }

  /** The reference the upload page last gave the uploader, as it is in the checking page's address. */
  function lastUploadReference() {
    return JSON.parse(callsTo(initiateUrl).at(-1)[1].body).metadata
      .uploadReference
  }

  /** The checking page as the uploader sends the browser to it, for the upload last started. */
  function ownCheckingPage() {
    return JSON.parse(callsTo(initiateUrl).at(-1)[1].body).redirect
  }

  function rejectedWith(rejectionCode) {
    return {
      packagingSubmission: submission({
        nextStep: 'UploadFile',
        latestFile: { id: FILE_ID, status: 'Rejected', rejectionCode }
      })
    }
  }

  function kept(uploadReference, nextStep = 'SubmitToRegulator') {
    return {
      packagingSubmission: submission({
        nextStep,
        latestFile: {
          id: FILE_ID,
          status: nextStep === 'UploadFile' ? 'Rejected' : 'Valid',
          rejectionCode: nextStep === 'UploadFile' ? 'FILE_VIRUS' : null,
          uploadReference
        }
      })
    }
  }

  /** Answers each start of an upload, and each request for somewhere to post it, with the next of these. */
  function eachUploadIsGiven(...uploads) {
    const answering = fetchMock.getMockImplementation()
    const started = [...uploads]
    const initiated = [...uploads]

    fetchMock.mockImplementation(async (url, options) => {
      if (url === startUploadUrl) {
        return json({
          packagingSubmissionId: SUBMISSION_ID,
          fileId: started.shift().fileId,
          callbackPath: CALLBACK_PATH
        })
      }
      if (url === initiateUrl) {
        const { uploadId } = initiated.shift()
        return json({ uploadId, uploadUrl: UPLOAD_URL }, 201)
      }
      return answering(url, options)
    })
  }

  test('Should show the spinner and reload itself while the file is being checked', async () => {
    const headers = await userWhoStartedAnUpload()

    const { statusCode, $ } = await getPage(ownCheckingPage(), headers)

    expect(statusCode).toBe(statusCodes.ok)
    expect($('h1').text().trim()).toBe('Checking packaging data file')
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'This will take a few seconds.'
    )
    expect($('[data-testid="app-page-body"]').text()).toContain(
      'Do not close the page and do not refresh it yourself.'
    )
    expect($('img[alt="Loading"]')).toHaveLength(1)
    expect($('meta[http-equiv="refresh"]').attr('content')).toBe(
      String(CHECKING_FILE_REFRESH_SECONDS)
    )
  })

  test('Should tell the backend which file was sent, for the signed-in user, each time it asks', async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()

    await getPage(page, headers)
    await getPage(page, headers)

    const calls = callsTo(fileSentUrl)
    expect(calls).toHaveLength(2)
    expect(callsTo(submissionUrl)).toHaveLength(0)
    const [, options] = calls[0]
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ fileId: FILE_ID })
    expect(options.headers).toMatchObject({
      'X-User-Id': USER_ID,
      'X-User-Type': 'Producer',
      'X-Organisation-Id': ORGANISATION_ID
    })
  })

  test.each(['SubmitToRegulator', 'PayResubmissionFee'])(
    'Should go on to check your answers when the next step is %s',
    async (nextStep) => {
      const headers = await userWhoStartedAnUpload()
      backendReturns([tile()], {
        packagingSubmission: submission({ nextStep })
      })

      const response = await getPage(ownCheckingPage(), headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(checkYourAnswers)
    }
  )

  // The backend gives no code for a file whose rows have errors: only for one that fails as a whole.
  test('Should go on to the error page when the file has errors in its rows', async () => {
    const headers = await userWhoStartedAnUpload()
    backendReturns([tile()], { packagingSubmission: submissionWithErrors() })

    const response = await getPage(ownCheckingPage(), headers)

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      `/report-packaging-data/check-packaging-data-error?${SUBMISSION_QUERY}`
    )
  })

  test.each([
    ['FILE_VIRUS', 'The selected file contains a virus'],
    ['FILE_EMPTY', 'The selected file is empty'],
    ['FILE_TOO_LARGE', 'The selected file must be smaller than 256MB'],
    ['FILE_INVALID_TYPE', 'The selected file must be a CSV'],
    [
      'FILE_UPLOAD_FAILED',
      'The selected file could not be uploaded – try again'
    ],
    // No code: the upload was sent without choosing a file.
    [null, 'Select a CSV file'],
    // A code the uploader adds later, which has no text of its own yet.
    [
      'FILE_SOMETHING_NEW',
      'The selected file could not be uploaded – try again'
    ]
  ])(
    'Should send the user back to upload again when the file was rejected (%s)',
    async (rejectionCode, message) => {
      const headers = await userWhoStartedAnUpload()
      const page = ownCheckingPage()
      backendReturns([tile()], rejectedWith(rejectionCode))

      const response = await getPage(page, headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(uploadPage)

      const { $ } = await getPage(uploadPage, headers)
      expect($('title').text().trim()).toMatch(/^Error: Upload packaging data/)
      expect($('.govuk-error-summary__title').text().trim()).toBe(
        'There is a problem'
      )
      const summaryLink = $('.govuk-error-summary__list a')
      expect(summaryLink.text().trim()).toBe(message)
      expect(summaryLink.attr('href')).toBe('#packaging-report-file')
      expect($('#packaging-report-file-error').text()).toContain(message)
    }
  )

  test('Should send the user back to upload again when no result came in time and the backend failed the upload', async () => {
    // The backend keeps the time limit, counted from when it was told the file was sent.
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    backendReturns([tile()], {
      packagingSubmission: submission({
        nextStep: 'UploadFile',
        latestFile: { id: FILE_ID, status: 'Failed', rejectionCode: null }
      })
    })

    const response = await getPage(page, headers)

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(uploadPage)

    const { $ } = await getPage(uploadPage, headers)
    expect($('.govuk-error-summary__list a').text().trim()).toBe(
      'The selected file could not be uploaded – try again'
    )
    expect($('.govuk-error-message').text()).toContain(
      'The selected file could not be uploaded – try again'
    )
  })

  test.each([
    [
      '80',
      'Column headings in the uploaded file might be missing, incorrect or in the wrong order. Check using the packaging data file generator tool and upload again.'
    ],
    // EPR's text for 82: it reports a file with no rows, or a row with no organisation id, as an empty file.
    ['82', 'The selected file is empty'],
    // A code the backend adds later, which has no text of its own yet.
    ['SOMETHING_NEW', 'The selected file could not be uploaded – try again']
  ])(
    'Should send the user back to upload a corrected file when the file as a whole failed validation (%s)',
    async (rejectionCode, message) => {
      const headers = await userWhoStartedAnUpload()
      const page = ownCheckingPage()
      backendReturns([tile()], {
        packagingSubmission: submission({
          nextStep: 'FixErrors',
          latestFile: {
            id: FILE_ID,
            status: 'Invalid',
            rejectionCode,
            errorCount: 1,
            warningCount: 0
          }
        })
      })

      const response = await getPage(page, headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(uploadPage)

      const { $ } = await getPage(uploadPage, headers)
      expect($('.govuk-error-summary__list a').text().trim()).toBe(message)
      expect($('#packaging-report-file-error').text()).toContain(message)
    }
  )

  test('Should send the user back to choose a file when the form was sent without one, without telling the backend a file was sent', async () => {
    // The uploader tells the backend nothing in this case.
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    backendReturns([tile()], {
      uploadStatus: {
        uploadStatus: 'ready',
        form: {},
        numberOfRejectedFiles: 0
      }
    })

    const response = await getPage(page, headers)

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(uploadPage)
    expect(callsTo(uploadStatusUrl)).toHaveLength(1)
    expect(callsTo(fileSentUrl)).toHaveLength(0)

    const { $ } = await getPage(uploadPage, headers)
    expect($('.govuk-error-summary__list a').text().trim()).toBe(
      'Select a CSV file'
    )
  })

  test.each([
    ['has not received the form yet', { uploadStatus: 'initiated', form: {} }],
    [
      'has a file that is scanned and on its way to the backend',
      { uploadStatus: 'ready', form: { file: { fileStatus: 'complete' } } }
    ]
  ])('Should keep waiting when the uploader %s', async (_, uploadStatus) => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    backendReturns([tile()], { uploadStatus })

    const { statusCode, $ } = await getPage(page, headers)

    expect(statusCode).toBe(statusCodes.ok)
    expect($('meta[http-equiv="refresh"]')).toHaveLength(1)
  })

  test('Should ask the uploader only until the backend has been told the file was sent, so a later reload works without it', async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()

    // The first load asks the uploader whether a file came, and tells the backend one did.
    await getPage(page, headers)
    expect(callsTo(uploadStatusUrl)).toHaveLength(1)

    // The uploader has since gone, and the backend has the file's result.
    backendReturns([tile()], {
      packagingSubmission: submission({
        nextStep: 'SubmitToRegulator',
        latestFile: { id: FILE_ID, status: 'Valid', rejectionCode: null }
      })
    })
    const backend = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) =>
      url === uploadStatusUrl
        ? json({ message: 'Not found' }, 404)
        : backend(url, options)
    )

    const response = await getPage(page, headers)

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(
      `/report-packaging-data/check-and-submit?${SUBMISSION_QUERY}`
    )
    expect(callsTo(uploadStatusUrl)).toHaveLength(1)
    expect(callsTo(fileSentUrl)).toHaveLength(2)
  })

  describe('when the session has started more than one upload', () => {
    const FIRST = { fileId: FILE_ID, uploadId: 'upload-1' }
    const SECOND = {
      fileId: '019ae6a0-0000-7000-8000-000000000003',
      uploadId: 'upload-2'
    }

    test("Should name the old upload's file when an old checking page is opened again after the upload page was shown", async () => {
      // Back, a reload or a tab left open: the upload started since must not be the one marked as sent.
      eachUploadIsGiven(FIRST, SECOND)
      const headers = await userWhoStartedAnUpload()
      const oldCheckingPage = ownCheckingPage()
      await getPage(oldCheckingPage, headers)
      await getPage(uploadPage, headers)

      await getPage(oldCheckingPage, headers)

      const sent = callsTo(fileSentUrl).map(
        ([, options]) => JSON.parse(options.body).fileId
      )
      expect(sent).toEqual([FIRST.fileId, FIRST.fileId])
    })

    test('Should send an older tab back to choose a file when its form was sent without one, without telling the backend', async () => {
      eachUploadIsGiven(FIRST, SECOND)
      const headers = await userWhoStartedAnUpload()
      const olderTab = ownCheckingPage()
      await getPage(uploadPage, headers)
      backendReturns([tile()], {
        uploadStatus: { uploadStatus: 'ready', form: {} }
      })

      const response = await getPage(olderTab, headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(uploadPage)
      // The uploader is asked about the older tab's own upload, not the session's newest.
      expect(callsTo(uploadStatusUrl)).toHaveLength(1)
      expect(callsTo(`${uploaderUrl}/status/upload-2`)).toHaveLength(0)
      expect(callsTo(fileSentUrl)).toHaveLength(0)

      const { $ } = await getPage(uploadPage, headers)
      expect($('.govuk-error-summary__list a').text().trim()).toBe(
        'Select a CSV file'
      )
    })
  })

  describe('when two uploads are under way for one submission', () => {
    test("Should go on to check your upload when the file kept is this page's", async () => {
      const headers = await userWhoStartedAnUpload()
      const own = lastUploadReference()
      backendReturns([tile()], kept(own))

      const response = await getPage(ownCheckingPage(), headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(checkYourAnswers)
    })

    test("Should send the user back to upload again when the file kept is another upload's", async () => {
      const headers = await userWhoStartedAnUpload()
      const page = ownCheckingPage()
      backendReturns([tile()], kept(OTHER_UPLOAD))

      const response = await getPage(page, headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(uploadPage)

      const { $ } = await getPage(uploadPage, headers)
      expect($('.govuk-error-summary__list a').text().trim()).toBe(
        'The selected file could not be uploaded – try again'
      )
    })

    test("Should not show another upload's rejection as this one's", async () => {
      const headers = await userWhoStartedAnUpload()
      const page = ownCheckingPage()
      backendReturns([tile()], kept(OTHER_UPLOAD, 'UploadFile'))

      await getPage(page, headers)

      const { $ } = await getPage(uploadPage, headers)
      expect($('.govuk-error-summary__list a').text().trim()).toBe(
        'The selected file could not be uploaded – try again'
      )
    })

    test('Should believe a backend that does not say which upload it kept', async () => {
      const headers = await userWhoStartedAnUpload()
      const page = ownCheckingPage()
      backendReturns([tile()], kept(undefined))

      const response = await getPage(page, headers)

      expect(response.headers.location).toBe(checkYourAnswers)
    })
  })

  describe("when the address names this session's upload with another submission or file", () => {
    // The uploader would be asked about this session's upload, and the backend told that another
    // upload's file had been sent.
    const ANOTHER_ID = '019ae6a0-0000-7000-8000-00000000000a'

    test.each([
      ['another file', (page) => page.replace(FILE_ID, ANOTHER_ID)],
      ['another submission', (page) => page.replace(SUBMISSION_ID, ANOTHER_ID)]
    ])(
      'Should show page not found for %s, without asking the uploader or telling the backend',
      async (_, changed) => {
        const headers = await userWhoStartedAnUpload()
        const page = changed(ownCheckingPage())
        fetchMock.mockClear()

        const { statusCode } = await getPage(page, headers)

        expect(statusCode).toBe(statusCodes.notFound)
        expect(fetchMock).not.toHaveBeenCalled()
      }
    )
  })

  describe('when the session ended before the form was sent, and the user has signed in again', () => {
    // The uploader takes the form whether or not the session is still there. The user is sent to
    // sign in, and comes back to the address the uploader gave, in a session that knows nothing of
    // the upload: not the uploader's id for it, so the page can't ask whether the form held a file.
    async function userWhoSignedInAgain() {
      await userWhoStartedAnUpload()

      return signIn(server)
    }

    /** What the backend has when it was never told a file was sent for the upload. */
    const NOT_SENT = [
      [
        'has no file for the submission',
        submission({ nextStep: 'UploadFile', latestFile: null })
      ],
      [
        'still has an earlier file as the latest',
        submission({
          nextStep: 'SubmitToRegulator',
          latestFile: {
            id: '019ae6a0-0000-7000-8000-000000000009',
            status: 'Valid',
            rejectionCode: null
          }
        })
      ]
    ]

    test.each(NOT_SENT)(
      'Should send the user straight back to choose a file when the backend %s',
      async (_, packagingSubmission) => {
        const headers = await userWhoSignedInAgain()
        const page = ownCheckingPage()
        backendReturns([tile()], { packagingSubmission })

        const response = await getPage(page, headers)

        expect(response.statusCode).toBe(302)
        expect(response.headers.location).toBe(uploadPage)

        const { $ } = await getPage(uploadPage, headers)
        expect($('.govuk-error-summary__title').text().trim()).toBe(
          'There is a problem'
        )
        expect($('.govuk-error-summary__list a').text().trim()).toBe(
          'Select a CSV file'
        )
      }
    )

    test('Should not tell the backend a file was sent, nor ask the uploader, as it cannot know', async () => {
      const headers = await userWhoSignedInAgain()
      const page = ownCheckingPage()
      backendReturns([tile()], { packagingSubmission: NOT_SENT[0][1] })
      fetchMock.mockClear()

      await getPage(page, headers)

      expect(callsTo(submissionUrl)).toHaveLength(1)
      expect(callsTo(fileSentUrl)).toHaveLength(0)
      expect(callsTo(uploadStatusUrl)).toHaveLength(0)
    })

    test('Should tell the backend the upload is abandoned when the upload page starts the next one, and only then', async () => {
      // If a file did go to the uploader, it still reports it. The backend must not take that for
      // the result of the upload started now.
      const headers = await userWhoSignedInAgain()
      const page = ownCheckingPage()
      backendReturns([tile()], { packagingSubmission: NOT_SENT[0][1] })
      await getPage(page, headers)
      fetchMock.mockClear()

      await getPage(uploadPage, headers)
      await getPage(uploadPage, headers)

      const started = callsTo(startUploadUrl).map(([, options]) =>
        JSON.parse(options.body)
      )
      expect(started[0]).toMatchObject({ abandonedFileId: FILE_ID })
      expect(started[1]).not.toHaveProperty('abandonedFileId')
    })

    test('Should carry on waiting when the backend already has the file as sent', async () => {
      // The session ended while the user was on this page, after it had said the file was sent.
      const headers = await userWhoSignedInAgain()
      const page = ownCheckingPage()
      fetchMock.mockClear()

      const { statusCode, $ } = await getPage(page, headers)

      expect(statusCode).toBe(statusCodes.ok)
      expect($('meta[http-equiv="refresh"]')).toHaveLength(1)
      expect(callsTo(fileSentUrl)).toHaveLength(0)
    })

    test('Should go on to check your upload when the uploader has already reported the file', async () => {
      const headers = await userWhoSignedInAgain()
      const page = ownCheckingPage()
      backendReturns([tile()], kept(lastUploadReference()))

      const response = await getPage(page, headers)

      expect(response.statusCode).toBe(302)
      expect(response.headers.location).toBe(checkYourAnswers)
    })

    test('Should send the user back to upload again, told why, when the uploader has already rejected the file', async () => {
      const headers = await userWhoSignedInAgain()
      const page = ownCheckingPage()
      backendReturns([tile()], rejectedWith('FILE_VIRUS'))

      const response = await getPage(page, headers)

      expect(response.headers.location).toBe(uploadPage)
      const { $ } = await getPage(uploadPage, headers)
      expect($('.govuk-error-summary__list a').text().trim()).toBe(
        'The selected file contains a virus'
      )
      expect(
        JSON.parse(callsTo(startUploadUrl).at(-1)[1].body)
      ).not.toHaveProperty('abandonedFileId')
    })
  })

  test.each([
    ['no submission', checkingPage],
    ['a submission that is not an id', `${checkingPage}?submission=not-an-id`],
    [
      'a file that is not an id',
      `${othersCheckingPage}&file=not-an-id&upload=${OTHER_UPLOAD}`
    ],
    [
      'a reference that is not one',
      `${othersCheckingPage}&file=${FILE_ID}&upload=not-a-reference`
    ]
  ])(
    'Should show page not found for %s, without asking the backend',
    async (_, page) => {
      const { statusCode } = await getPage(page, await signIn(server))

      expect(statusCode).toBe(statusCodes.notFound)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  describe("when it is waiting for a file this session didn't send", () => {
    test.each([
      ['has no upload in its address', othersCheckingPage],
      [
        'names an upload but not its file',
        `${othersCheckingPage}&upload=${OTHER_UPLOAD}`
      ]
    ])(
      'Should only read the submission, and wait, when it %s',
      async (_, page) => {
        const headers = await userWhoStartedAnUpload()

        const { statusCode, $ } = await getPage(page, headers)

        expect(statusCode).toBe(statusCodes.ok)
        expect($('meta[http-equiv="refresh"]')).toHaveLength(1)
        const calls = callsTo(submissionUrl)
        expect(calls).toHaveLength(1)
        expect(calls[0][1].method).toBe('GET')
        expect(calls[0][1].headers).toMatchObject({
          'X-User-Id': USER_ID,
          'X-User-Type': 'Producer',
          'X-Organisation-Id': ORGANISATION_ID
        })
        expect(callsTo(fileSentUrl)).toHaveLength(0)
        expect(callsTo(uploadStatusUrl)).toHaveLength(0)
      }
    )

    test.each([
      ['rejected', rejectedWith('FILE_VIRUS')],
      ['kept', kept(OTHER_UPLOAD)]
    ])(
      'Should go back to the upload page with nothing to say once that file is %s',
      async (_, result) => {
        const headers = await userWhoStartedAnUpload()
        backendReturns([tile()], result)

        const response = await getPage(othersCheckingPage, headers)

        expect(response.statusCode).toBe(302)
        expect(response.headers.location).toBe(uploadPage)

        const { $ } = await getPage(uploadPage, headers)
        expect($('.govuk-error-summary')).toHaveLength(0)
      }
    )
  })

  test('Should ask the backend which period the submission is for only when sending the user back to upload', async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    fetchMock.mockClear()

    // Waiting: it reloads every few seconds, and asks only about the file.
    await getPage(page, headers)
    expect(callsTo(tilesUrl)).toHaveLength(0)

    backendReturns([tile()], rejectedWith('FILE_VIRUS'))
    const response = await getPage(page, headers)

    expect(response.headers.location).toBe(uploadPage)
    expect(callsTo(tilesUrl)).toHaveLength(1)
  })

  test("Should show page not found, when sending the user back to upload, if the submission's period is not one the backend offers", async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    backendReturns([tile()], {
      packagingSubmission: {
        ...rejectedWith('FILE_VIRUS').packagingSubmission,
        submissionPeriodId: 99
      }
    })

    const { statusCode } = await getPage(page, headers)

    expect(statusCode).toBe(statusCodes.notFound)
  })

  test('Should show why a file was rejected only once', async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    backendReturns([tile()], rejectedWith('FILE_VIRUS'))
    await getPage(page, headers)
    await getPage(uploadPage, headers)

    const { $ } = await getPage(uploadPage, headers)

    expect($('.govuk-error-summary')).toHaveLength(0)
  })

  test('Should prefix where it sends the user with the forwarded prefix', async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    backendReturns([tile()], {
      packagingSubmission: submission({ nextStep: 'SubmitToRegulator' })
    })

    const response = await getPage(page, {
      ...headers,
      'x-forwarded-prefix': '/submit-packaging'
    })

    expect(response.headers.location).toBe(
      `/submit-packaging${checkYourAnswers}`
    )
  })

  describe('when the address names a submission the backend does not have for the user', () => {
    test.each(NO_SUCH_SUBMISSION)(
      "Should show page not found while waiting for someone else's file, when the submission %s",
      async (_, refused) => {
        const headers = await signIn(server)
        backendAlsoReturns({ [submissionUrl]: refused })

        const { statusCode } = await getPage(othersCheckingPage, headers)

        expect(statusCode).toBe(statusCodes.notFound)
      }
    )

    test.each(NO_SUCH_SUBMISSION)(
      'Should show page not found to a user who has signed in again, when the submission %s',
      async (_, refused) => {
        const headers = await signIn(server)
        backendAlsoReturns({ [submissionUrl]: refused })

        const { statusCode } = await getPage(
          `${checkingPage}?${SUBMISSION_QUERY}&file=${FILE_ID}&upload=${OTHER_UPLOAD}`,
          headers
        )

        expect(statusCode).toBe(statusCodes.notFound)
        expect(callsTo(fileSentUrl)).toHaveLength(0)
      }
    )
  })

  test('Should show the service problem page when the backend cannot be reached', async () => {
    const headers = await userWhoStartedAnUpload()
    const page = ownCheckingPage()
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))

    const { statusCode } = await getPage(page, headers)

    expect(statusCode).toBe(statusCodes.serviceUnavailable)
  })
})

describe('#reportPackagingDataCheckYourAnswersController', () => {
  const checkYourAnswersPath = '/report-packaging-data/check-and-submit'
  const checkYourAnswers = `${checkYourAnswersPath}?${SUBMISSION_QUERY}`
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  /** The backend's answer once a file has been uploaded, checked and found valid. */
  const readyToSubmit = (file = {}) =>
    submission({
      nextStep: 'SubmitToRegulator',
      latestFile: {
        id: FILE_ID,
        status: 'Valid',
        fileName: 'packaging-data.csv',
        errorCount: 0,
        warningCount: 3,
        startedAt: '2026-11-13T09:00:00+00:00',
        sentAt: '2026-11-13T11:34:56+00:00',
        rejectionCode: null,
        ...file
      }
    })

  /**
   * Signs a user in, with the backend holding that submission. The page's address names the
   * submission, so the session needs nothing but the sign-in.
   */
  async function userWithAnUpload(packagingSubmission) {
    backendReturns([tile()], { packagingSubmission })

    return signIn(server)
  }

  /** The summary list as `{ key: value }`. */
  function summaryOf(result) {
    const $ = load(result)

    return Object.fromEntries(
      $('.govuk-summary-list__row')
        .toArray()
        .map((row) => [
          $(row).find('.govuk-summary-list__key').text().trim(),
          $(row).find('.govuk-summary-list__value').text().trim()
        ])
    )
  }

  test('Should show what was uploaded', async () => {
    const headers = await userWithAnUpload(readyToSubmit())

    const { result, statusCode } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    expect(statusCode).toBe(statusCodes.ok)
    const $ = load(result)
    expect($('h1').text().trim()).toBe('Check and submit')
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June (H1) 2026'
    )
    expect($('.govuk-back-link').attr('href')).toBe(
      '/report-packaging-data/packaging-report-upload?period=2026-H1'
    )
    // The time the file was sent, not the time the upload page was shown. No "Submitted by": the
    // user's name isn't known yet.
    expect(summaryOf(result)).toEqual({
      'Report period': 'January to June (H1) 2026',
      'Uploaded file': 'packaging-data.csv',
      Warnings: '3',
      'Date and time uploaded': '13 November 2026, 11:34am'
    })
  })

  test('Should show 0 warnings when the backend gives no count', async () => {
    const headers = await userWithAnUpload(
      readyToSubmit({ warningCount: null })
    )

    const { result } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    expect(summaryOf(result).Warnings).toBe('0')
  })

  test('Should show the upload time in UK time', async () => {
    const headers = await userWithAnUpload(
      readyToSubmit({ sentAt: '2026-07-01T13:05:00+00:00' })
    )

    const { result } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    expect(summaryOf(result)['Date and time uploaded']).toBe(
      '1 July 2026, 2:05pm'
    )
  })

  // The day and month come from Intl's Welsh; am and pm from the locale files, as Intl gives
  // English ones for Welsh.
  test.each([
    ['2026-07-01T13:05:00+00:00', '1 Gorffennaf 2026, 2:05pm (welsh)'],
    ['2026-11-13T09:34:00+00:00', '13 Tachwedd 2026, 9:34am (welsh)']
  ])('Should show the upload time %s in Welsh', async (sentAt, expected) => {
    const headers = await userWithAnUpload(readyToSubmit({ sentAt }))

    const { result } = await server.inject({
      method: 'GET',
      url: `${checkYourAnswers}&lang=cy`,
      headers
    })

    expect(summaryOf(result)['Date and time uploaded (welsh)']).toBe(expected)
  })

  test('Should link the file name to its download', async () => {
    const headers = await userWithAnUpload(readyToSubmit())

    const { result } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    const $ = load(result)
    const link = $('.govuk-summary-list a')
    expect(link).toHaveLength(1)
    expect(link.text().trim()).toBe('packaging-data.csv')
    expect(link.attr('href')).toBe(
      `/report-packaging-data/uploaded-file?${SUBMISSION_QUERY}&file=${FILE_ID}`
    )
    // Changing the file is not built yet.
    expect($('.govuk-summary-list__actions')).toHaveLength(0)
  })

  test('Should escape a file name that has markup in it', async () => {
    const headers = await userWithAnUpload(
      readyToSubmit({ fileName: '<img src=x onerror=alert(1)>.csv' })
    )

    const { result } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    const $ = load(result)
    expect($('.govuk-summary-list img')).toHaveLength(0)
    expect($('.govuk-summary-list a').text().trim()).toBe(
      '<img src=x onerror=alert(1)>.csv'
    )
  })

  test('Should show the confirmation and a button that submits the file shown', async () => {
    const headers = await userWithAnUpload(readyToSubmit())

    const { result } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    const $ = load(result)
    const body = $('[data-testid="app-page-body"]')
    expect(body.find('.govuk-warning-text__text').text()).toContain(
      'Your organisation may face enforcement action if the data you submit is inaccurate.'
    )
    expect(body.find('.govuk-checkboxes__label').text().trim()).toBe(
      'I confirm that the data I am submitting is accurate to the best of my knowledge.'
    )
    expect(body.find('.govuk-checkboxes__input').prop('checked')).toBe(false)
    const form = body.find('form')
    expect(form.attr('method')).toBe('post')
    expect(form.attr('action')).toBe(checkYourAnswers)
    expect(form.find('input[name="crumb"]').attr('value')).toBeTruthy()
    expect(form.find('input[name="file"]').attr('value')).toBe(FILE_ID)
    const button = form.find('button.govuk-button')
    expect(button.text().trim()).toBe('Submit packaging data')
    expect(button.attr('type')).toBe('submit')
    expect(button.attr('data-prevent-double-click')).toBe('true')
    expect($('.govuk-error-summary')).toHaveLength(0)
  })

  test.each(NO_SUCH_SUBMISSION)(
    'Should show page not found when the submission in the address %s',
    async (_, refused) => {
      const headers = await userWithAnUpload(readyToSubmit())
      backendAlsoReturns({ [submissionUrl]: refused })

      const { statusCode } = await server.inject({
        method: 'GET',
        url: checkYourAnswers,
        headers
      })

      expect(statusCode).toBe(statusCodes.notFound)
    }
  )

  test('Should send a submission that is already with the regulator to its submitted page', async () => {
    const headers = await userWithAnUpload({
      ...submission({ nextStep: null }),
      status: 'SubmittedToRegulator'
    })

    const { statusCode, headers: responseHeaders } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })

    expect(statusCode).toBe(302)
    expect(responseHeaders.location).toBe(
      `/report-packaging-data/upload-success?${SUBMISSION_QUERY}`
    )
  })

  test('Should show the page in Welsh', async () => {
    const headers = await userWithAnUpload(readyToSubmit())

    const { result } = await server.inject({
      method: 'GET',
      url: `${checkYourAnswers}&lang=cy`,
      headers
    })

    const $ = load(result)
    expect($('h1').text().trim()).toBe('Check and submit (welsh)')
    expect($('.govuk-back-link').attr('href')).toBe(
      '/report-packaging-data/packaging-report-upload?period=2026-H1&lang=cy'
    )
    expect(Object.keys(summaryOf(result))).toContain('Report period (welsh)')
  })

  test.each(['AwaitFileCheck', 'UploadFile', null])(
    'Should send the user to choose a period when the next step is %s',
    async (nextStep) => {
      const headers = await userWithAnUpload(submission({ nextStep }))

      const { statusCode, headers: responseHeaders } = await server.inject({
        method: 'GET',
        url: checkYourAnswers,
        headers
      })

      expect(statusCode).toBe(302)
      expect(responseHeaders.location).toBe('/report-packaging-data')
    }
  )

  test('Should ask the backend for the submission in the address, for the signed-in user', async () => {
    const headers = await userWithAnUpload(readyToSubmit())

    await server.inject({ method: 'GET', url: checkYourAnswers, headers })

    const calls = callsTo(submissionUrl)
    expect(calls).toHaveLength(1)
    expect(calls[0][1].headers).toMatchObject({
      'X-User-Id': USER_ID,
      'X-User-Type': 'Producer',
      'X-Organisation-Id': ORGANISATION_ID
    })
  })

  test.each([
    ['no submission', checkYourAnswersPath],
    [
      'a submission that is not an id',
      `${checkYourAnswersPath}?submission=not-an-id`
    ]
  ])(
    'Should show page not found for %s, without asking the backend',
    async (_, url) => {
      const { statusCode } = await server.inject({
        method: 'GET',
        url,
        headers: await signIn(server)
      })

      expect(statusCode).toBe(statusCodes.notFound)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )

  test("Should take the period from the submission, by the backend's tiles", async () => {
    // The first tile is another period's: the submission's is found by its id.
    backendReturns([tile({ code: '2025-H2', id: 99 }), tile()], {
      packagingSubmission: readyToSubmit()
    })

    const { result } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers: await signIn(server)
    })

    expect(summaryOf(result)['Report period']).toBe('January to June (H1) 2026')
    expect(callsTo(tilesUrl)).toHaveLength(1)
  })

  test.each([
    ['is not one the backend offers', [tile({ id: 99 })]],
    [
      'has more than one data period',
      [
        {
          ...tile(),
          dataCollectionPeriods: [
            ...tile().dataCollectionPeriods,
            ...tile({ code: '2026-H2' }).dataCollectionPeriods
          ]
        }
      ]
    ],
    [
      'has a data period the locale files have no text for',
      [tile({ code: '2099-H1' })]
    ]
  ])(
    "Should show page not found when the submission's period %s",
    async (_, tiles) => {
      backendReturns(tiles, { packagingSubmission: readyToSubmit() })

      const { statusCode, result } = await server.inject({
        method: 'GET',
        url: checkYourAnswers,
        headers: await signIn(server)
      })

      expect(statusCode).toBe(statusCodes.notFound)
      expect(result).not.toContain('packaging-data.csv')
    }
  )

  test('Should still show an upload whose period has since closed', async () => {
    const packagingSubmission = readyToSubmit()
    backendReturns([tile({ isOpen: false })], { packagingSubmission })

    const { statusCode } = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers: await signIn(server)
    })

    expect(statusCode).toBe(statusCodes.ok)
  })
})

/**
 * Adds to what the backend returns: `responses` maps a URL to a function of the request's options
 * that gives its response. Every other URL is answered as before.
 */
function backendAlsoReturns(responses) {
  const others = fetchMock.getMockImplementation()

  fetchMock.mockImplementation(async (url, options) =>
    url in responses ? responses[url](options) : others(url, options)
  )
}

/** The backend's answer once a file has been checked: ready to submit. */
function checkedSubmission() {
  return submission({
    nextStep: 'SubmitToRegulator',
    latestFile: {
      id: FILE_ID,
      status: 'Valid',
      fileName: 'packaging-data.csv',
      warningCount: 0,
      sentAt: '2026-11-13T11:34:56+00:00',
      rejectionCode: null
    }
  })
}

/** The backend's answer once a file has been checked and found to have errors. */
function submissionWithErrors(errorCount = 3, warningCount = 0) {
  return submission({
    nextStep: 'FixErrors',
    latestFile: {
      id: FILE_ID,
      status: 'Invalid',
      fileName: 'packaging-data.csv',
      errorCount,
      warningCount,
      sentAt: '2026-11-13T11:34:56+00:00',
      rejectionCode: null
    }
  })
}

/** The backend's answer for a submission that has gone to the regulator. */
function submittedSubmission(id = SUBMISSION_ID) {
  return {
    ...submission({ nextStep: null }),
    id,
    status: 'SubmittedToRegulator'
  }
}

describe('#reportPackagingDataErrorController', () => {
  const errorPage = `/report-packaging-data/check-packaging-data-error?${SUBMISSION_QUERY}`
  const uploadPage =
    '/report-packaging-data/packaging-report-upload?period=2026-H1'
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function getPage(url, packagingSubmission) {
    backendReturns([tile()], { packagingSubmission })
    const response = await server.inject({
      method: 'GET',
      url,
      headers: await signIn(server)
    })

    return { ...response, $: load(response.result) }
  }

  test('Should say the file cannot be uploaded and what to do', async () => {
    const { $, statusCode } = await getPage(errorPage, submissionWithErrors())

    expect(statusCode).toBe(statusCodes.ok)
    expect($('title').text()).toContain('Error: File cannot be uploaded')
    expect($('h1').text()).toContain('File cannot be uploaded')
    expect($('[data-testid="app-heading-caption"]').text().trim()).toBe(
      'January to June (H1) 2026'
    )
    // The link and the back link go to the upload page for the submission's period.
    expect($('[data-testid="upload-again"]').attr('href')).toBe(uploadPage)
    expect($('[data-testid="upload-again"]').text().trim()).toBe(
      'Return to Upload packaging data'
    )
    expect($('.govuk-back-link').attr('href')).toBe(uploadPage)
    // No warnings: nothing is said of them.
    expect($('[data-testid="warning-count"]')).toHaveLength(0)
    expect($('[data-testid="what-to-do"] li')).toHaveLength(2)
    // No trail: the default one would end with the page's title, "Error: File cannot be uploaded".
    expect($('.govuk-breadcrumbs')).toHaveLength(0)
  })

  test.each([
    [1, '1 error that you must fix before you can upload your file'],
    [3, '3 errors that you must fix before you can upload your file'],
    [30612, '30,612 errors that you must fix before you can upload your file']
  ])('Should say how many errors there are (%i)', async (errorCount, text) => {
    const { $ } = await getPage(errorPage, submissionWithErrors(errorCount))

    expect($('[data-testid="error-count"]').text().trim()).toBe(text)
  })

  test('Should show the page in Welsh, with its link in Welsh', async () => {
    const { $ } = await getPage(`${errorPage}&lang=cy`, submissionWithErrors())

    expect($('html').attr('lang')).toBe('cy')
    expect($('[data-testid="error-count"]').text().trim()).toBe(
      '3 errors that you must fix before you can upload your file (welsh)'
    )
    expect($('[data-testid="upload-again"]').attr('href')).toBe(
      `${uploadPage}&lang=cy`
    )
    expect($('.govuk-back-link').attr('href')).toBe(`${uploadPage}&lang=cy`)
  })

  test.each([
    [
      1,
      '1 warning that you should check, but does not stop you uploading your file'
    ],
    [
      12,
      '12 warnings that you should check, but do not stop you uploading your file'
    ],
    [
      1204,
      '1,204 warnings that you should check, but do not stop you uploading your file'
    ]
  ])(
    'Should say how many warnings there are, and to check them (%i)',
    async (warningCount, text) => {
      const { $ } = await getPage(
        errorPage,
        submissionWithErrors(3, warningCount)
      )

      expect($('[data-testid="warning-count"]').text().trim()).toBe(text)
      expect($('[data-testid="what-to-do"] li')).toHaveLength(3)
      expect($('[data-testid="what-to-do"] li').eq(1).text()).toContain(
        'Check any warnings.'
      )
    }
  )

  test('Should go back to choose a period when the file has no errors to fix', async () => {
    const { statusCode, headers } = await getPage(
      errorPage,
      checkedSubmission()
    )

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/report-packaging-data')
  })

  test('Should be where check and submit sends a file with errors', async () => {
    const { statusCode, headers } = await getPage(
      `/report-packaging-data/check-and-submit?${SUBMISSION_QUERY}&lang=cy`,
      submissionWithErrors()
    )

    expect(statusCode).toBe(302)
    expect(headers.location).toBe(`${errorPage}&lang=cy`)
  })
})

describe('#reportPackagingDataSubmitController', () => {
  const checkYourAnswers = `/report-packaging-data/check-and-submit?${SUBMISSION_QUERY}`
  const submitUrl = `${submissionUrl}/submit`
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  /**
   * Sends the page's form as a browser would: it loads the page for its CSRF token and cookie,
   * then posts the fields with them.
   */
  async function sendForm(headers, fields, { withCrumb = true } = {}) {
    const page = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })
    const crumb = /name="crumb" value="([^"]*)"/.exec(page.result)?.[1]
    const newCookies = [page.headers['set-cookie'] ?? []]
      .flat()
      .map((cookie) => cookie.split(';')[0])

    return server.inject({
      method: 'POST',
      url: checkYourAnswers,
      headers: {
        cookie: [headers.cookie, ...newCookies].join('; '),
        'content-type': 'application/x-www-form-urlencoded'
      },
      payload: new URLSearchParams({
        ...(withCrumb && { crumb }),
        ...fields
      }).toString()
    })
  }

  const ticked = {
    file: FILE_ID,
    'packaging-data-confirmation': 'confirmed'
  }

  async function userReadyToSubmit(submit = () => json(submittedSubmission())) {
    backendReturns([tile()], { packagingSubmission: checkedSubmission() })
    backendAlsoReturns({ [submitUrl]: submit })

    return signIn(server)
  }

  test('Should submit the file the user was shown, and go to the submitted page', async () => {
    const headers = await userReadyToSubmit()

    const { statusCode, headers: responseHeaders } = await sendForm(
      headers,
      ticked
    )

    expect(statusCode).toBe(302)
    expect(responseHeaders.location).toBe(
      `/report-packaging-data/upload-success?${SUBMISSION_QUERY}`
    )
    const calls = callsTo(submitUrl)
    expect(calls).toHaveLength(1)
    expect(calls[0][1].method).toBe('POST')
    expect(JSON.parse(calls[0][1].body)).toEqual({ fileId: FILE_ID })
    expect(calls[0][1].headers).toMatchObject({
      'X-User-Id': USER_ID,
      'X-User-Type': 'Producer',
      'X-Organisation-Id': ORGANISATION_ID
    })
  })

  test("Should follow the submission in the backend's answer", async () => {
    const answered = '019ae6a0-0000-8000-8000-000000000001'
    const headers = await userReadyToSubmit(() =>
      json(submittedSubmission(answered))
    )

    const { headers: responseHeaders } = await sendForm(headers, ticked)

    expect(responseHeaders.location).toBe(
      `/report-packaging-data/upload-success?submission=${answered}`
    )
  })

  test('Should show the page again with an error when the confirmation is not ticked', async () => {
    const headers = await userReadyToSubmit()

    const { statusCode, result } = await sendForm(headers, { file: FILE_ID })

    expect(statusCode).toBe(statusCodes.ok)
    expect(callsTo(submitUrl)).toHaveLength(0)
    const $ = load(result)
    expect($('title').text().trim()).toMatch(/^Error: Check and submit/)
    expect($('.govuk-error-summary__title').text().trim()).toBe(
      'There is a problem'
    )
    const summaryLink = $('.govuk-error-summary__list a')
    expect(summaryLink.text().trim()).toBe(
      'Confirm that the data you are submitting is accurate'
    )
    // The link goes to the checkbox the message is about.
    expect($(summaryLink.attr('href'))).toHaveLength(1)
    expect($('.govuk-error-message').text()).toContain(
      'Confirm that the data you are submitting is accurate'
    )
    // The rest of the page is as it was.
    expect($('.govuk-summary-list a').text().trim()).toBe('packaging-data.csv')
  })

  test('Should send the user back to check the upload when the backend refuses to submit', async () => {
    // A newer file has been uploaded since the page was shown, or it has already been submitted.
    const headers = await userReadyToSubmit(() =>
      json({ errorCode: 'packaging.file_not_current' }, 409)
    )

    const { statusCode, headers: responseHeaders } = await sendForm(
      headers,
      ticked
    )

    expect(statusCode).toBe(302)
    expect(responseHeaders.location).toBe(checkYourAnswers)
  })

  test.each(NO_SUCH_SUBMISSION)(
    'Should send the user to check the upload, which then says page not found, when the submission %s',
    async (_, refused) => {
      const headers = await userReadyToSubmit(refused)

      const { statusCode, headers: responseHeaders } = await sendForm(
        headers,
        ticked
      )

      expect(statusCode).toBe(302)
      expect(responseHeaders.location).toBe(checkYourAnswers)
    }
  )

  test('Should show the error page when the backend fails', async () => {
    const headers = await userReadyToSubmit(() => json({}, 500))

    const { statusCode } = await sendForm(headers, ticked)

    expect(statusCode).toBe(statusCodes.serviceUnavailable)
  })

  test('Should refuse a form sent without the CSRF token', async () => {
    const headers = await userReadyToSubmit()

    const { statusCode } = await sendForm(headers, ticked, { withCrumb: false })

    expect(statusCode).toBe(statusCodes.forbidden)
    expect(callsTo(submitUrl)).toHaveLength(0)
  })

  test('Should refuse a form that does not name a file', async () => {
    const headers = await userReadyToSubmit()

    const { statusCode } = await sendForm(headers, {
      file: 'not-an-id',
      'packaging-data-confirmation': 'confirmed'
    })

    expect(statusCode).toBe(statusCodes.badRequest)
    expect(callsTo(submitUrl)).toHaveLength(0)
  })
})

describe('#reportPackagingDataUploadedFileController', () => {
  const uploadedFilePath = '/report-packaging-data/uploaded-file'
  const uploadedFile = `${uploadedFilePath}?${SUBMISSION_QUERY}&file=${FILE_ID}`
  const contentUrl = `${submissionUrl}/files/${FILE_ID}/content`
  const csv = 'organisation_id,subsidiary_id\n100001,\n'
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should download the file as the backend gives it', async () => {
    backendAlsoReturns({
      [contentUrl]: () =>
        new Response(csv, {
          headers: {
            'Content-Type': 'text/csv',
            'Content-Disposition':
              "attachment; filename=packaging-data.csv; filename*=UTF-8''packaging-data.csv"
          }
        })
    })

    const { statusCode, headers, payload } = await server.inject({
      method: 'GET',
      url: uploadedFile,
      headers: await signIn(server)
    })

    expect(statusCode).toBe(statusCodes.ok)
    expect(headers['content-type']).toContain('text/csv')
    expect(headers['content-disposition']).toBe(
      "attachment; filename=packaging-data.csv; filename*=UTF-8''packaging-data.csv"
    )
    expect(payload).toBe(csv)
    const calls = callsTo(contentUrl)
    expect(calls).toHaveLength(1)
    expect(calls[0][1].headers).toMatchObject({
      'X-User-Id': USER_ID,
      'X-User-Type': 'Producer',
      'X-Organisation-Id': ORGANISATION_ID
    })
  })

  test('Should show page not found for a file the backend does not have', async () => {
    backendAlsoReturns({
      [contentUrl]: () =>
        json({ errorCode: 'packaging.file_not_found' }, statusCodes.notFound)
    })

    const { statusCode } = await server.inject({
      method: 'GET',
      url: uploadedFile,
      headers: await signIn(server)
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })

  test.each(NO_SUCH_SUBMISSION)(
    'Should show page not found when the submission in the address %s',
    async (_, refused) => {
      backendAlsoReturns({ [contentUrl]: refused })

      const { statusCode } = await server.inject({
        method: 'GET',
        url: uploadedFile,
        headers: await signIn(server)
      })

      expect(statusCode).toBe(statusCodes.notFound)
    }
  )

  test.each([
    ['no file', `${uploadedFilePath}?${SUBMISSION_QUERY}`],
    ['a file that is not an id', `${uploadedFile}x`],
    ['no submission', `${uploadedFilePath}?file=${FILE_ID}`]
  ])(
    'Should show page not found for %s, without asking the backend',
    async (_, url) => {
      const { statusCode } = await server.inject({
        method: 'GET',
        url,
        headers: await signIn(server)
      })

      expect(statusCode).toBe(statusCodes.notFound)
      expect(fetchMock).not.toHaveBeenCalled()
    }
  )
})

describe('#reportPackagingDataSubmittedController', () => {
  const submitted = `/report-packaging-data/upload-success?${SUBMISSION_QUERY}`
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should say the report was submitted, and for which period', async () => {
    backendReturns([tile()], { packagingSubmission: submittedSubmission() })

    const { statusCode, result } = await server.inject({
      method: 'GET',
      url: submitted,
      headers: await signIn(server)
    })

    expect(statusCode).toBe(statusCodes.ok)
    const $ = load(result)
    expect($('h1.govuk-panel__title').text().trim()).toBe(
      'Packaging report submitted'
    )
    expect($('.govuk-panel__body').text().trim()).toBe(
      'January to June (H1) 2026'
    )
    const body = $('[data-testid="app-page-body"]')
    expect(body.find('h2').text().trim()).toBe('What happens next')
    expect(body.text()).toContain(
      "We've sent your report to the regulator for approval."
    )
    // No email is sent yet, so the page doesn't say one was.
    expect(body.text()).not.toContain('email')

    const viewStatus = body.find('[data-testid="view-status"]')
    expect(viewStatus.attr('href')).toBe('/report-packaging-data')
    expect(viewStatus.parent().text().trim()).toBe(
      'You can view the status of your packaging report from Report packaging data.'
    )
    const returnHome = body.find(
      '[data-testid="return-to-report-packaging-data"]'
    )
    expect(returnHome.attr('href')).toBe('/report-packaging-data')
    expect(returnHome.text().trim()).toBe('Return to Report packaging data')
  })

  test('Should show the page in Welsh', async () => {
    backendReturns([tile()], { packagingSubmission: submittedSubmission() })

    const { result } = await server.inject({
      method: 'GET',
      url: `${submitted}&lang=cy`,
      headers: await signIn(server)
    })

    const $ = load(result)
    expect($('h1').text().trim()).toBe('Packaging report submitted (welsh)')
    expect($('[data-testid="app-page-body"] h2').text().trim()).toBe(
      'Beth sy’n digwydd nesaf'
    )
  })

  test('Should send the user to choose a period when the submission has not been submitted', async () => {
    backendReturns([tile()], { packagingSubmission: checkedSubmission() })

    const { statusCode, headers } = await server.inject({
      method: 'GET',
      url: submitted,
      headers: await signIn(server)
    })

    expect(statusCode).toBe(302)
    expect(headers.location).toBe('/report-packaging-data')
  })

  test.each(NO_SUCH_SUBMISSION)(
    'Should show page not found when the submission in the address %s',
    async (_, refused) => {
      backendAlsoReturns({ [submissionUrl]: refused })

      const { statusCode } = await server.inject({
        method: 'GET',
        url: submitted,
        headers: await signIn(server)
      })

      expect(statusCode).toBe(statusCodes.notFound)
    }
  )

  test('Should show page not found without a submission in the address', async () => {
    const { statusCode } = await server.inject({
      method: 'GET',
      url: '/report-packaging-data/upload-success',
      headers: await signIn(server)
    })

    expect(statusCode).toBe(statusCodes.notFound)
  })
})

// SUB-450: Welsh is carried in the address (?lang=cy) through the journey, including the CDP
// uploader's redirect and this service's own redirects.
describe('report packaging data journey in Welsh', () => {
  const uploadPage =
    '/report-packaging-data/packaging-report-upload?period=2026-H1&lang=cy'
  const checkYourAnswers = `/report-packaging-data/check-and-submit?${SUBMISSION_QUERY}&lang=cy`
  let server

  beforeAll(async () => {
    server = await createTestServer()
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  async function getPage(url, headers) {
    const response = await server.inject({ method: 'GET', url, headers })

    return { ...response, $: load(response.result) }
  }

  /** The checking page as the uploader sends the browser to it, for the upload last started. */
  function ownCheckingPage() {
    return JSON.parse(callsTo(initiateUrl).at(-1)[1].body).redirect
  }

  test('Should show the upload page in Welsh, with its back link in Welsh', async () => {
    const { $ } = await getPage(uploadPage, await signIn(server))

    expect($('html').attr('lang')).toBe('cy')
    expect($('.govuk-back-link').attr('href')).toBe(
      '/report-packaging-data/start?period=2026-H1&lang=cy'
    )
    expect($('.govuk-back-link').text().trim()).toBe('Yn ôl')
  })

  test('Should have the uploader send the browser on in Welsh', async () => {
    await getPage(uploadPage, await signIn(server))

    expect(ownCheckingPage()).toMatch(
      /^\/report-packaging-data\/checking-packaging-data-file\?.*&lang=cy$/
    )
  })

  test('Should show the checking page in Welsh', async () => {
    const headers = await signIn(server)
    await getPage(uploadPage, headers)

    const { $ } = await getPage(ownCheckingPage(), headers)

    expect($('html').attr('lang')).toBe('cy')
  })

  test('Should go on to check your answers in Welsh', async () => {
    const headers = await signIn(server)
    await getPage(uploadPage, headers)
    backendReturns([tile()], {
      packagingSubmission: submission({ nextStep: 'SubmitToRegulator' })
    })

    const response = await getPage(ownCheckingPage(), headers)

    expect(response.headers.location).toBe(checkYourAnswers)
  })

  test('Should send the user back to upload again in Welsh', async () => {
    const headers = await signIn(server)
    await getPage(uploadPage, headers)
    backendReturns([tile()], {
      packagingSubmission: submission({
        nextStep: 'UploadFile',
        latestFile: {
          id: FILE_ID,
          status: 'Rejected',
          rejectionCode: 'FILE_VIRUS'
        }
      })
    })

    const response = await getPage(ownCheckingPage(), headers)

    expect(response.headers.location).toBe(uploadPage)
  })

  test('Should send English redirects with no lang', async () => {
    const headers = await signIn(server)
    await getPage(
      '/report-packaging-data/packaging-report-upload?period=2026-H1',
      headers
    )
    backendReturns([tile()], {
      packagingSubmission: submission({ nextStep: 'SubmitToRegulator' })
    })

    const response = await getPage(ownCheckingPage(), headers)

    expect(response.headers.location).toBe(
      `/report-packaging-data/check-and-submit?${SUBMISSION_QUERY}`
    )
  })

  const submittedPage = `/report-packaging-data/upload-success?${SUBMISSION_QUERY}&lang=cy`

  test('Should link a submitted period to what was submitted, in Welsh', async () => {
    backendReturns([tile()], {
      foundSubmission: { ...submission(), status: 'SubmittedToRegulator' }
    })

    const { $ } = await getPage(
      '/report-packaging-data?lang=cy',
      await signIn(server)
    )

    expect($('[data-testid="report-now-2026-H1"]').attr('href')).toBe(
      submittedPage
    )
  })

  test('Should send the user to the submitted page in Welsh when the period has been submitted', async () => {
    const answering = fetchMock.getMockImplementation()
    fetchMock.mockImplementation(async (url, options) =>
      url === startUploadUrl
        ? json(
            {
              errorCode: 'packaging.upload_not_allowed',
              packagingSubmissionId: SUBMISSION_ID
            },
            409
          )
        : answering(url, options)
    )

    const response = await getPage(uploadPage, await signIn(server))

    expect(response.headers.location).toBe(submittedPage)
  })

  test("Should keep Welsh in check your upload's form and download link", async () => {
    backendReturns([tile()], { packagingSubmission: checkedSubmission() })

    const { $ } = await getPage(checkYourAnswers, await signIn(server))

    expect($('[data-testid="app-page-body"] form').attr('action')).toBe(
      checkYourAnswers
    )
    expect($('a[download]').attr('href')).toBe(
      `/report-packaging-data/uploaded-file?${SUBMISSION_QUERY}&file=${FILE_ID}&lang=cy`
    )
  })

  test('Should send a submission already with the regulator to its submitted page in Welsh', async () => {
    backendReturns([tile()], { packagingSubmission: submittedSubmission() })

    const response = await getPage(checkYourAnswers, await signIn(server))

    expect(response.headers.location).toBe(submittedPage)
  })

  /** Posts check your upload's form, in Welsh, as a browser would after loading the page. */
  async function submitInWelsh(fields) {
    backendReturns([tile()], { packagingSubmission: checkedSubmission() })
    backendAlsoReturns({
      [`${submissionUrl}/submit`]: () => json(submittedSubmission())
    })
    const headers = await signIn(server)
    const page = await server.inject({
      method: 'GET',
      url: checkYourAnswers,
      headers
    })
    const crumb = /name="crumb" value="([^"]*)"/.exec(page.result)?.[1]
    const newCookies = [page.headers['set-cookie'] ?? []]
      .flat()
      .map((cookie) => cookie.split(';')[0])

    return server.inject({
      method: 'POST',
      url: checkYourAnswers,
      headers: {
        cookie: [headers.cookie, ...newCookies].join('; '),
        'content-type': 'application/x-www-form-urlencoded'
      },
      payload: new URLSearchParams({ crumb, ...fields }).toString()
    })
  }

  test('Should submit and go to the submitted page in Welsh', async () => {
    const response = await submitInWelsh({
      file: FILE_ID,
      'packaging-data-confirmation': 'confirmed'
    })

    expect(response.statusCode).toBe(302)
    expect(response.headers.location).toBe(submittedPage)
  })

  test('Should show the confirmation error in Welsh', async () => {
    const response = await submitInWelsh({ file: FILE_ID })

    const $ = load(response.result)
    expect($('html').attr('lang')).toBe('cy')
    expect($('.govuk-error-summary__list').text().trim()).toBe(
      'Confirm that the data you are submitting is accurate (welsh)'
    )
    expect($('.govuk-error-message .govuk-visually-hidden').text()).toBe(
      'Error (welsh):'
    )
  })

  test("Should keep Welsh in the submitted page's links", async () => {
    backendReturns([tile()], { packagingSubmission: submittedSubmission() })

    const { $ } = await getPage(submittedPage, await signIn(server))

    expect($('[data-testid="view-status"]').attr('href')).toBe(
      '/report-packaging-data?lang=cy'
    )
    expect(
      $('[data-testid="return-to-report-packaging-data"]').attr('href')
    ).toBe('/report-packaging-data?lang=cy')
  })
})
