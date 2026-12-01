import {
  IdTokenError,
  readIdTokenProfile
} from '#/server/plugins/azure-ad-b2c-auth.js'

const settings = {
  instance: 'https://tenant.b2clogin.com/',
  clientId: 'test-client-id'
}

const oneHour = 3600

function nowInSeconds() {
  return Math.floor(Date.now() / 1000)
}

function validClaims() {
  return {
    sub: '00000000-0000-4000-8000-000000000001',
    aud: 'test-client-id',
    iss: 'https://tenant.b2clogin.com/11111111-1111-4111-8111-111111111111/v2.0/',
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
    ]
  ])('Should refuse with %s', (code, idToken) => {
    expect(() => readIdTokenProfile(idToken, settings)).toThrow(
      new IdTokenError(code)
    )
  })
})
