import { config } from '#/config/config.js'
import { createWasteOrganisationsService } from './waste-organisations.service.js'

const organisation = {
  organisationId: 'e2316c5e-d434-41da-8274-494dc0762d20',
  name: 'POP QUEST LTD',
  referenceNumbers: [{ service: 'rpd', referenceNumber: '165282' }]
}

function serviceAnswering(body, status = 200) {
  const fetchImpl = vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
      })
  )
  const service = createWasteOrganisationsService({
    baseUrl: 'http://stubs.test/waste-organisations/',
    fetchImpl
  })

  return { service, fetchImpl }
}

describe('#createWasteOrganisationsService', () => {
  test('Should ask for the organisation by its reference number, with no API key', async () => {
    const { service, fetchImpl } = serviceAnswering(organisation)

    expect(await service.organisationByReferenceNumber('165282')).toEqual(
      organisation
    )

    const [url, options] = fetchImpl.mock.calls[0]
    expect(url).toBe(
      'http://stubs.test/waste-organisations/organisations/165282'
    )
    expect(options.method).toBe('GET')
    expect(options.headers).not.toHaveProperty('Authorization')
  })

  test('Should keep a reference number inside its part of the path', async () => {
    const { service, fetchImpl } = serviceAnswering(organisation)

    await service.organisationByReferenceNumber('../admin?x=1')

    expect(fetchImpl.mock.calls[0][0]).toBe(
      'http://stubs.test/waste-organisations/organisations/..%2Fadmin%3Fx%3D1'
    )
  })

  test('Should give null when there is no such organisation', async () => {
    const { service } = serviceAnswering(undefined, 404)

    expect(await service.organisationByReferenceNumber('999999')).toBeNull()
  })

  test('Should throw any other failure', async () => {
    const { service } = serviceAnswering(undefined, 500)

    await expect(
      service.organisationByReferenceNumber('165282')
    ).rejects.toMatchObject({ name: 'ApiError', status: 500 })
  })

  test('Should throw when the answer has no organisation id', async () => {
    const { service } = serviceAnswering({ name: 'POP QUEST LTD' })

    await expect(
      service.organisationByReferenceNumber('165282')
    ).rejects.toThrow('had no organisation id')
  })

  test('Should say so when it is not configured', () => {
    expect(() => createWasteOrganisationsService({ baseUrl: '' })).toThrow(
      'waste-organisations API is not configured (missing baseUrl)'
    )
  })

  test('Should be set to the stub when run locally', () => {
    expect(config.get('wasteOrganisationsApi.baseUrl')).toBe(
      'http://localhost:8086/waste-organisations'
    )
  })
})
