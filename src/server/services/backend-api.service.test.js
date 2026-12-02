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

    test('uses its own config by default', () => {
      expect(() => createBackendApiService(backend)).not.toThrow()
    })
  }
)
