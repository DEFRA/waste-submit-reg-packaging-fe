import {
  IdTokenError,
  createIssuerLookup,
  readIdTokenProfile
} from '#/server/auth/azure-ad-b2c.js'

const issuer =
  'https://tenant.b2clogin.com/11111111-1111-4111-8111-111111111111/v2.0/'

const settings = {
  clientId: 'test-client-id',
  issuer
}

const oneHour = 3600

function nowInSeconds() {
  return Math.floor(Date.now() / 1000)
}

function validClaims() {
  return {
    sub: '00000000-0000-4000-8000-000000000001',
    aud: 'test-client-id',
    iss: issuer,
    exp: nowInSeconds() + oneHour
  }
}

function idTokenWith(claims) {
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')

  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.signature`
}

function without(claims, name) {
  const { [name]: _removed, ...rest } = claims
  return rest
}

describe('readIdTokenProfile', () => {
  test('Should return the claims of a valid token', () => {
    const claims = validClaims()

    expect(readIdTokenProfile(idTokenWith(claims), settings)).toEqual(claims)
  })

  test('Should accept a token whose audiences include this service', () => {
    const claims = {
      ...validClaims(),
      aud: ['another-client', 'test-client-id']
    }

    expect(readIdTokenProfile(idTokenWith(claims), settings)).toEqual(claims)
  })

  test.each([
    ['id-token-missing', undefined],
    ['id-token-missing', ''],
    ['id-token-no-sub', 'not-a-token'],
    ['id-token-no-sub', idTokenWith(without(validClaims(), 'sub'))],
    ['id-token-expired', idTokenWith(without(validClaims(), 'exp'))],
    [
      'id-token-expired',
      idTokenWith({ ...validClaims(), exp: nowInSeconds() - 1 })
    ],
    ['id-token-wrong-audience', idTokenWith(without(validClaims(), 'aud'))],
    [
      'id-token-wrong-audience',
      idTokenWith({ ...validClaims(), aud: 'another-client' })
    ],
    ['id-token-wrong-issuer', idTokenWith(without(validClaims(), 'iss'))],
    [
      'id-token-wrong-issuer',
      idTokenWith({ ...validClaims(), iss: 'not-a-url' })
    ],
    [
      'id-token-wrong-issuer',
      idTokenWith({
        ...validClaims(),
        iss: 'https://other.b2clogin.com/11111111-1111-4111-8111-111111111111/v2.0/'
      })
    ],
    [
      'id-token-wrong-issuer',
      idTokenWith({
        ...validClaims(),
        iss: 'https://tenant.b2clogin.com/22222222-2222-4222-8222-222222222222/v2.0/'
      })
    ],
    [
      'id-token-wrong-issuer',
      idTokenWith({
        ...validClaims(),
        iss: 'https://tenant.b2clogin.com/11111111-1111-4111-8111-111111111111/v2.0/extra'
      })
    ]
  ])('Should refuse with %s', (code, idToken) => {
    expect(() => readIdTokenProfile(idToken, settings)).toThrow(
      new IdTokenError(code)
    )
  })
})

test('readIdTokenProfile should refuse every token when the expected issuer is unknown', () => {
  expect(() =>
    readIdTokenProfile(idTokenWith(validClaims()), {
      ...settings,
      issuer: undefined
    })
  ).toThrow(new IdTokenError('id-token-wrong-issuer'))
})

describe('createIssuerLookup', () => {
  const metadataUrl =
    'https://tenant.b2clogin.com/tenant.onmicrosoft.com/B2C_1A_FLOW/v2.0/.well-known/openid-configuration'

  test("Should return the issuer from B2C's metadata", async () => {
    const fetchMetadata = vi.fn().mockResolvedValue({ issuer })

    await expect(
      createIssuerLookup(metadataUrl, fetchMetadata)()
    ).resolves.toBe(issuer)
    expect(fetchMetadata).toHaveBeenCalledWith(metadataUrl)
  })

  test('Should read the metadata once, and keep the issuer', async () => {
    const fetchMetadata = vi.fn().mockResolvedValue({ issuer })
    const getIssuer = createIssuerLookup(metadataUrl, fetchMetadata)

    await getIssuer()
    await getIssuer()

    expect(fetchMetadata).toHaveBeenCalledTimes(1)
  })

  test.each([
    ['cannot be read', () => Promise.reject(new Error('timeout'))],
    ['has no issuer', () => Promise.resolve({})],
    ['has an empty issuer', () => Promise.resolve({ issuer: '' })],
    ['is not JSON', () => Promise.resolve('<html>')]
  ])(
    'Should fail with b2c-metadata-unavailable when the metadata %s',
    async (_case, fetchMetadata) => {
      await expect(
        createIssuerLookup(metadataUrl, fetchMetadata)()
      ).rejects.toThrow(new IdTokenError('b2c-metadata-unavailable'))
    }
  )

  test('Should try the metadata again after a failure', async () => {
    const fetchMetadata = vi
      .fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ issuer })
    const getIssuer = createIssuerLookup(metadataUrl, fetchMetadata)

    await expect(getIssuer()).rejects.toThrow(IdTokenError)
    await expect(getIssuer()).resolves.toBe(issuer)
  })
})
