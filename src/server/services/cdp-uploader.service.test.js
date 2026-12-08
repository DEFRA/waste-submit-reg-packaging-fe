import { createCdpUploaderService } from './cdp-uploader.service.js'

const upload = {
  redirect: '/report-packaging-data/checking-packaging-data-file',
  callback:
    'http://backend.test/packaging/file-uploads/file-1/scan-result/token',
  metadata: { uploadReference: 'an-upload' },
  mimeTypes: ['text/csv'],
  maxFileSize: 1000
}

const options = (fetchImpl) => ({
  url: 'http://uploader.test',
  bucket: 'a-bucket',
  fetchImpl
})

const json = (body, status = 201) =>
  new Response(JSON.stringify(body), { status })

describe('#createCdpUploaderService', () => {
  test('initiate() asks the uploader for somewhere to post a file, for our bucket', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      json({
        uploadId: 'upload-1',
        uploadUrl: '/upload-and-scan/upload-1',
        statusUrl: 'http://uploader.test/status/upload-1'
      })
    )
    const service = createCdpUploaderService(options(fetchImpl))

    await expect(service.initiate(upload)).resolves.toEqual({
      uploadId: 'upload-1',
      uploadUrl: '/upload-and-scan/upload-1'
    })

    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('http://uploader.test/initiate')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ ...upload, s3Bucket: 'a-bucket' })
    expect(init.headers.Authorization).toBeUndefined()
  })

  test('initiate() fails when the response has no upload URL', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ uploadId: 'upload-1' }))
    const service = createCdpUploaderService(options(fetchImpl))

    const error = await service.initiate(upload).catch((e) => e)

    expect(error.name).toBe('ApiError')
    expect(error.serviceName).toBe('cdp-uploader')
    expect(error.message).toContain('had no upload URL')
  })

  test('initiate() fails with the status when the uploader refuses, such as a bucket it may not write to', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ message: 'no' }, 400))
    const service = createCdpUploaderService(options(fetchImpl))

    const error = await service.initiate(upload).catch((e) => e)

    expect(error.name).toBe('ApiError')
    expect(error.status).toBe(400)
  })

  test.each([
    ['received with no file', { uploadStatus: 'ready', form: {} }, true],
    [
      'received with no file but other fields',
      { uploadStatus: 'ready', form: { reference: 'abc' } },
      true
    ],
    ['not received yet', { uploadStatus: 'initiated', form: {} }, false],
    [
      'received with a file being scanned',
      { uploadStatus: 'pending', form: { file: { fileStatus: 'pending' } } },
      false
    ],
    [
      'received with a scanned file',
      { uploadStatus: 'ready', form: { file: { fileStatus: 'complete' } } },
      false
    ]
  ])(
    'wasSentWithoutAFile() is right for an upload %s',
    async (_, body, expected) => {
      const fetchImpl = vi.fn().mockResolvedValue(json(body, 200))
      const service = createCdpUploaderService(options(fetchImpl))

      await expect(service.wasSentWithoutAFile('upload-1')).resolves.toBe(
        expected
      )
      expect(fetchImpl).toHaveBeenCalledWith(
        'http://uploader.test/status/upload-1',
        expect.objectContaining({ method: 'GET' })
      )
    }
  )

  test.each([
    ['bucket', { url: 'http://uploader.test', bucket: '' }, 'missing bucket'],
    ['URL', { url: '', bucket: 'a-bucket' }, 'missing baseUrl']
  ])('fails when it has no %s', (_, incomplete, message) => {
    expect(() => createCdpUploaderService(incomplete)).toThrow(message)
  })

  test('uses its own config by default', () => {
    expect(() => createCdpUploaderService()).not.toThrow()
  })
})
