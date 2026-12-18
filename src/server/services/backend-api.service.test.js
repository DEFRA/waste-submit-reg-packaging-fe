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
      const tiles = [{ id: 7, isOpen: true }]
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
          submissionPeriodId: 7
        })
      ).resolves.toEqual(started)

      const [url, init] = fetchImpl.mock.calls[0]
      expect(url).toBe('http://backend.test/packaging/submissions/file-uploads')
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body)).toEqual({
        organisationId: 'organisation-1',
        submissionPeriodId: 7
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
        submissionPeriodId: 7,
        abandonedFileId: 'file-1'
      })

      expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
        organisationId: 'organisation-1',
        submissionPeriodId: 7,
        abandonedFileId: 'file-1'
      })
    })

    test('startPackagingFileUpload() fails when the response has no callback path', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(json({ packagingSubmissionId: 'submission-1' }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      const error = await service
        .startPackagingFileUpload(user, { submissionPeriodId: 7 })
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
        service.startPackagingFileUpload(user, { submissionPeriodId: 7 })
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
        .startPackagingFileUpload(user, { submissionPeriodId: 7 })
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

    // The backend has no such submission for the user: none with that id, or another organisation's.
    const noSuchSubmission = [
      ['there is none with that id (404)', 404, 'packaging.not_found'],
      [
        "it is another organisation's (403)",
        403,
        'packaging.not_your_organisation'
      ]
    ]
    const refusal = (status, errorCode) =>
      new Response(JSON.stringify({ errorCode }), {
        status,
        headers: { 'Content-Type': 'application/json' }
      })

    test.each(noSuchSubmission)(
      'packagingSubmission() returns null when %s',
      async (_, status, errorCode) => {
        const fetchImpl = vi.fn().mockResolvedValue(refusal(status, errorCode))
        const service = createBackendApiService(backend, testOptions(fetchImpl))

        await expect(
          service.packagingSubmission(user, 'submission-1')
        ).resolves.toBeNull()
      }
    )

    test('packagingSubmission() throws for any other failure', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(new Response('', { status: 403 }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingSubmission(user, 'submission-1')
      ).rejects.toMatchObject({ status: 403 })
    })

    test.each(noSuchSubmission)(
      'submitPackagingSubmission() returns null when %s',
      async (_, status, errorCode) => {
        const fetchImpl = vi.fn().mockResolvedValue(refusal(status, errorCode))
        const service = createBackendApiService(backend, testOptions(fetchImpl))

        await expect(
          service.submitPackagingSubmission(user, 'submission-1', 'file-1')
        ).resolves.toBeNull()
      }
    )

    test("packagingFileContent() returns null when the submission is another organisation's (403)", async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(refusal(403, 'packaging.not_your_organisation'))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingFileContent(user, 'submission-1', 'file-1')
      ).resolves.toBeNull()
    })

    test('submitPackagingSubmission() submits the file, as the user, and returns the submission', async () => {
      const submission = { id: 'submission-1', status: 'SubmittedToRegulator' }
      const fetchImpl = vi.fn().mockResolvedValue(json(submission))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.submitPackagingSubmission(user, 'submission-1', 'file-1')
      ).resolves.toEqual(submission)

      const [url, init] = fetchImpl.mock.calls[0]
      expect(url).toBe(
        'http://backend.test/packaging/submissions/submission-1/submit'
      )
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body)).toEqual({ fileId: 'file-1' })
      expect(init.headers).toMatchObject(userHeaders)
    })

    test('submitPackagingSubmission() returns null when the backend refuses to submit (409)', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ errorCode: 'packaging.file_not_current' }),
            { status: 409, headers: { 'Content-Type': 'application/json' } }
          )
        )
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.submitPackagingSubmission(user, 'submission-1', 'file-1')
      ).resolves.toBeNull()
    })

    test('submitPackagingSubmission() throws for any other failure', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(new Response('', { status: 500 }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.submitPackagingSubmission(user, 'submission-1', 'file-1')
      ).rejects.toMatchObject({ status: 500 })
    })

    test('packagingFileContent() returns the response for the file, asked for as the user', async () => {
      const fetchImpl = vi.fn().mockResolvedValue(
        new Response('a,b\n1,2\n', {
          status: 200,
          headers: { 'Content-Type': 'text/csv' }
        })
      )
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      const response = await service.packagingFileContent(
        user,
        'submission-1',
        'file-1'
      )

      // The body is not read here: it is the caller's to pass on.
      expect(response.bodyUsed).toBe(false)
      await expect(response.text()).resolves.toBe('a,b\n1,2\n')
      const [url, init] = fetchImpl.mock.calls[0]
      expect(url).toBe(
        'http://backend.test/packaging/submissions/submission-1/files/file-1/content'
      )
      expect(init.method).toBe('GET')
      expect(init.headers).toMatchObject({ ...userHeaders, Accept: '*/*' })
    })

    test('packagingFileContent() returns null when the backend has no such file (404)', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(new Response('', { status: 404 }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingFileContent(user, 'submission-1', 'file-1')
      ).resolves.toBeNull()
    })

    test('packagingFileContent() throws for any other failure', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(new Response('', { status: 403 }))
      const service = createBackendApiService(backend, testOptions(fetchImpl))

      await expect(
        service.packagingFileContent(user, 'submission-1', 'file-1')
      ).rejects.toMatchObject({ status: 403 })
    })

    test('uses its own config by default', () => {
      expect(() => createBackendApiService(backend)).not.toThrow()
    })
  }
)
