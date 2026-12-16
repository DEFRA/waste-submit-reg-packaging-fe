import { buildNavigation } from './build-navigation.js'

// context.js gives buildNavigation its link builder, which adds the forwarded prefix and the
// language (tested in context.test.js). Here, one that marks the path it was given.
const pageHref = (path) => `/prefix${path}?linked`

describe('#buildNavigation', () => {
  test('Should provide expected navigation details', () => {
    expect(
      buildNavigation({ path: '/non-existent-path' }, 'en', pageHref)
    ).toEqual([
      {
        current: false,
        text: 'Home',
        href: '/prefix/report-packaging-data?linked'
      }
    ])
  })

  test('Should provide expected highlighted navigation details', () => {
    expect(
      buildNavigation({ path: '/report-packaging-data' }, 'en', pageHref)
    ).toEqual([
      {
        current: true,
        text: 'Home',
        href: '/prefix/report-packaging-data?linked'
      }
    ])
  })

  test('Should name the links in Welsh', () => {
    expect(
      buildNavigation({ path: '/report-packaging-data' }, 'cy', pageHref)
    ).toMatchObject([{ text: 'Hafan' }])
  })
})
