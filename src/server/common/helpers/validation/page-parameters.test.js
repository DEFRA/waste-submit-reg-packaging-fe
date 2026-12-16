import Boom from '@hapi/boom'
import hapi from '@hapi/hapi'
import Joi from 'joi'

import { statusCodes } from '#/server/common/constants/status-codes.js'
import { pageParameterFailAction, pageQuery } from './page-parameters.js'

describe('#pageQuery', () => {
  const schema = pageQuery({ period: Joi.string().required() })

  test('Should accept the keys the page names', () => {
    expect(schema.validate({ period: '2026-H1' }).error).toBeUndefined()
  })

  test('Should allow keys the page does not name, such as lang and tracking parameters', () => {
    const { error } = schema.validate({
      period: '2026-H1',
      lang: 'cy',
      utm_source: 'newsletter'
    })

    expect(error).toBeUndefined()
  })

  test('Should reject a missing key', () => {
    expect(schema.validate({ lang: 'cy' }).error).toBeDefined()
  })
})

describe('#pageParameterFailAction', () => {
  let server

  beforeAll(async () => {
    server = hapi.server({
      routes: { validate: { failAction: pageParameterFailAction } }
    })
    server.route([
      {
        method: 'GET',
        path: '/page/{id}',
        options: {
          validate: {
            query: pageQuery({ period: Joi.string().required() }),
            params: Joi.object({ id: Joi.number().integer() })
          }
        },
        handler: () => 'the page'
      },
      {
        method: 'POST',
        path: '/form',
        options: {
          validate: { payload: Joi.object({ name: Joi.string().required() }) }
        },
        handler: () => 'saved'
      }
    ])
    await server.initialize()
  })

  afterAll(async () => {
    await server.stop({ timeout: 0 })
  })

  test('Should let a valid request through', async () => {
    const { statusCode, result } = await server.inject('/page/1?period=2026-H1')

    expect(statusCode).toBe(statusCodes.ok)
    expect(result).toBe('the page')
  })

  test.each([
    ['a missing query parameter', '/page/1'],
    ['a query parameter given twice', '/page/1?period=a&period=b'],
    ['a malformed path parameter', '/page/abc?period=2026-H1']
  ])('Should answer page not found for %s', async (_, url) => {
    const { statusCode } = await server.inject(url)

    expect(statusCode).toBe(statusCodes.notFound)
  })

  test('Should leave an invalid form payload as a bad request', async () => {
    const { statusCode } = await server.inject({
      method: 'POST',
      url: '/form',
      payload: {}
    })

    expect(statusCode).toBe(statusCodes.badRequest)
  })

  test('Should rethrow an error that is not a validation failure', () => {
    const error = Boom.badImplementation('something else')

    expect(() => pageParameterFailAction(null, null, error)).toThrow(error)
  })
})
