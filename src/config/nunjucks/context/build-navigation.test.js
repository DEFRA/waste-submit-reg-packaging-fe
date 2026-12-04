import { buildNavigation } from './build-navigation.js'

function mockRequest(options) {
  return { ...options }
}

describe('#buildNavigation', () => {
  test('Should provide expected navigation details', () => {
    expect(
      buildNavigation(mockRequest({ path: '/non-existent-path' }))
    ).toEqual([
      {
        current: false,
        text: 'Home',
        href: '/report-packaging-data'
      }
    ])
  })

  test('Should provide expected highlighted navigation details', () => {
    expect(
      buildNavigation(mockRequest({ path: '/report-packaging-data' }))
    ).toEqual([
      {
        current: true,
        text: 'Home',
        href: '/report-packaging-data'
      }
    ])
  })

  test('Should prefix service links with the forwarded prefix', () => {
    expect(
      buildNavigation(
        mockRequest({
          path: '/report-packaging-data',
          headers: { 'x-forwarded-prefix': '/submit-packaging' }
        })
      )
    ).toEqual([
      {
        current: true,
        text: 'Home',
        href: '/submit-packaging/report-packaging-data'
      }
    ])
  })
})
