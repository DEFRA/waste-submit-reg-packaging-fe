import { renderComponent } from '#/test-helpers/component-helpers.js'

describe('Heading Component', () => {
  let $heading

  describe('With caption', () => {
    beforeEach(() => {
      $heading = renderComponent('heading', {
        text: 'Services',
        caption: 'A page showing available services'
      })
    })

    test('Should render app heading component', () => {
      expect($heading('[data-testid="app-heading"]')).toHaveLength(1)
    })

    test('Should contain expected heading', () => {
      expect($heading('[data-testid="app-heading-title"]').text().trim()).toBe(
        'Services'
      )
    })

    test('Should have expected heading caption', () => {
      expect(
        $heading('[data-testid="app-heading-caption"]').text().trim()
      ).toBe('A page showing available services')
    })

    test('Should put the caption above the heading', () => {
      const children = $heading('[data-testid="app-heading"] > div')
        .children()
        .map((_, element) => $heading(element).attr('data-testid'))
        .get()

      expect(children).toEqual(['app-heading-caption', 'app-heading-title'])
    })

    test('Should use the default sizes', () => {
      expect(
        $heading('[data-testid="app-heading-caption"]').hasClass(
          'govuk-caption-m'
        )
      ).toBe(true)
      expect(
        $heading('[data-testid="app-heading-title"]').hasClass(
          'govuk-heading-xl'
        )
      ).toBe(true)
    })
  })

  describe('With sizes', () => {
    beforeEach(() => {
      $heading = renderComponent('heading', {
        text: 'Report packaging data',
        caption: 'January to June 2026 (H1)',
        captionSize: 'l',
        headingSize: 'l'
      })
    })

    test('Should size the caption and heading', () => {
      expect(
        $heading('[data-testid="app-heading-caption"]').hasClass(
          'govuk-caption-l'
        )
      ).toBe(true)
      expect(
        $heading('[data-testid="app-heading-title"]').hasClass(
          'govuk-heading-l'
        )
      ).toBe(true)
    })
  })

  describe('Without caption', () => {
    beforeEach(() => {
      $heading = renderComponent('heading', { text: 'Services' })
    })

    test('Should not render a caption', () => {
      expect($heading('[data-testid="app-heading-caption"]')).toHaveLength(0)
    })
  })
})
