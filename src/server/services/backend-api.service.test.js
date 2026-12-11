import {
  createBackendApiService,
  WASTE_SUBMIT_REG_PACKAGING_API
} from './backend-api.service.js'

describe.each([WASTE_SUBMIT_REG_PACKAGING_API])(
  '#createBackendApiService($name)',
  (backend) => {
    test('describe() calls GET /describe and returns the service name', async () => {
      const fetchImpl = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ service: backend.name }), {
          status: 200
        })
      )
      const service = createBackendApiService(backend, {
        baseUrl: 'http://backend.test',
        clientId: 'TestClient',
        clientSecret: 'test-secret',
        fetchImpl
      })

      await expect(service.describe()).resolves.toBe(backend.name)
      expect(fetchImpl).toHaveBeenCalledWith(
        'http://backend.test/describe',
        expect.objectContaining({ method: 'GET' })
      )
    })

    const testOptions = (fetchImpl) => ({
      baseUrl: 'http://backend.test',
      clientId: 'TestClient',
      clientSecret: 'test-secret',
      fetchImpl
    })
    const json = (body) => new Response(JSON.stringify(body), { status: 200 })

    test('packagingSubmissionPeriodTiles() asks for the tiles a submitter can see and returns the items', async () => {
      const tiles = [{ name: 'January to June 2026', isOpen: true }]
      const fetchImpl = vi.fn().mockResolvedValue(json({ items: tiles }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingSubmissionPeriodTiles({
          submitterType: 'DirectProducer',
          producerSize: 'Large'
        })
      ).resolves.toEqual(tiles)
      expect(fetchImpl).toHaveBeenCalledWith(
        'http://backend.test/submission-periods/packaging-tiles?submitterType=DirectProducer&producerSize=Large',
        expect.objectContaining({ method: 'GET' })
      )
    })

    test('packagingSubmissionPeriodTiles() leaves out the producer size when there is none', async () => {
      const fetchImpl = vi.fn().mockResolvedValue(json({ items: [] }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingSubmissionPeriodTiles({
          submitterType: 'ComplianceScheme'
        })
      ).resolves.toEqual([])
      expect(fetchImpl).toHaveBeenCalledWith(
        'http://backend.test/submission-periods/packaging-tiles?submitterType=ComplianceScheme',
        expect.anything()
      )
    })

    test('packagingSubmissionPeriodTiles() fails when the response is not a list in items', async () => {
      // An older backend returned a bare array.
      const fetchImpl = vi.fn().mockResolvedValue(json([]))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      const error = await service
        .packagingSubmissionPeriodTiles({ submitterType: 'DirectProducer' })
        .catch((e) => e)

      expect(error.name).toBe('ApiError')
      expect(error.message).toContain('had no items')
    })

    const user = { userId: 'user-1', organisationId: 'organisation-1' }
    const userHeaders = {
      'X-User-Id': 'user-1',
      'X-User-Type': 'Producer',
      'X-Organisation-Id': 'organisation-1'
    }

    test('startPackagingFileUpload() starts an upload for the user and returns what the backend made', async () => {
      const started = {
        packagingSubmissionId: 'submission-1',
        fileId: 'file-1',
        callbackPath: '/packaging/file-uploads/file-1/scan-result/token'
      }
      const fetchImpl = vi.fn().mockResolvedValue(json(started))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.startPackagingFileUpload(user, {
          submissionPeriod: 'January to June 2026'
        })
      ).resolves.toEqual(started)

      const [url, init] = fetchImpl.mock.calls[0]
      expect(url).toBe('http://backend.test/packaging/submissions/file-uploads')
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body)).toEqual({
        organisationId: 'organisation-1',
        submissionPeriod: 'January to June 2026'
      })
      expect(init.headers).toMatchObject(userHeaders)
    })

    test('startPackagingFileUpload() names an upload it has given up on, when there is one', async () => {
      const fetchImpl = vi.fn().mockResolvedValue(
        json({
          packagingSubmissionId: 'submission-1',
          fileId: 'file-2',
          callbackPath: '/packaging/file-uploads/file-2/scan-result/token'
        })
      )
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await service.startPackagingFileUpload(user, {
        submissionPeriod: 'January to June 2026',
        abandonedFileId: 'file-1'
      })

      expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
        organisationId: 'organisation-1',
        submissionPeriod: 'January to June 2026',
        abandonedFileId: 'file-1'
      })
    })

    test('startPackagingFileUpload() fails when the response has no callback path', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(json({ packagingSubmissionId: 'submission-1' }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      const error = await service
        .startPackagingFileUpload(user, { submissionPeriod: 'A period' })
        .catch((e) => e)

      expect(error.name).toBe('ApiError')
      expect(error.message).toContain('had no submission or callback path')
    })

    test('startPackagingFileUpload() says an upload is in progress when the backend refuses for that reason', async () => {
      const refusal = new Response(
        JSON.stringify({
          status: 409,
          errorCode: 'packaging.upload_in_progress',
          packagingSubmissionId: 'submission-1'
        }),
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
      )
      const fetchImpl = vi.fn().mockResolvedValue(refusal)
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.startPackagingFileUpload(user, { submissionPeriod: 'A period' })
      ).resolves.toEqual({
        uploadInProgress: true,
        packagingSubmissionId: 'submission-1'
      })
    })

    test('startPackagingFileUpload() fails when the backend refuses for any other reason', async () => {
      const refusal = new Response(
        JSON.stringify({ errorCode: 'packaging.upload_not_allowed' }),
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } }
      )
      const fetchImpl = vi.fn().mockResolvedValue(refusal)
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      const error = await service
        .startPackagingFileUpload(user, { submissionPeriod: 'A period' })
        .catch((e) => e)

      expect(error.name).toBe('ApiError')
      expect(error.errorCode).toBe('packaging.upload_not_allowed')
    })

    test('recordPackagingFileSent() tells the backend which file, as the user, and returns the submission', async () => {
      const submission = { id: 'submission-1', nextStep: 'AwaitFileCheck' }
      const fetchImpl = vi.fn().mockResolvedValue(json(submission))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.recordPackagingFileSent(user, 'submission-1', 'file-1')
      ).resolves.toEqual(submission)

      const [url, init] = fetchImpl.mock.calls[0]
      expect(url).toBe(
        'http://backend.test/packaging/submissions/submission-1/file-sent'
      )
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body)).toEqual({ fileId: 'file-1' })
      expect(init.headers).toMatchObject(userHeaders)
    })

    test('packagingSubmission() returns the submission, asked for as the user', async () => {
      const submission = { id: 'submission-1', nextStep: 'AwaitFileCheck' }
      const fetchImpl = vi.fn().mockResolvedValue(json(submission))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingSubmission(user, 'submission-1')
      ).resolves.toEqual(submission)

      const [url, init] = fetchImpl.mock.calls[0]
      expect(url).toBe('http://backend.test/packaging/submissions/submission-1')
      expect(init.method).toBe('GET')
      expect(init.headers).toMatchObject(userHeaders)
    })

    test('uses its own config by default', () => {
      expect(() => createBackendApiService(backend)).not.toThrow()
    })
  }
)
