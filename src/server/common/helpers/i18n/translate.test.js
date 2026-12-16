import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { hasTranslation, pageI18n, translate } from './translate.js'

const localesPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../locales'
)

function keysOf(dictionary, prefix = '') {
  return Object.entries(dictionary).flatMap(([key, value]) =>
    typeof value === 'object'
      ? keysOf(value, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  )
}

describe('#translate', () => {
  test.each(['cy-GB', 'CY'])(
    'Should read a locale given as %s as cy',
    (locale) => {
      expect(translate(locale, 'common.nav.home')).toBe('Hafan')
    }
  )

  test('Should return the English text', () => {
    expect(translate('en', 'reportPackagingData.start.startNow')).toBe(
      'Start now'
    )
  })

  test('Should return the Welsh text', () => {
    expect(translate('cy', 'reportPackagingData.start.startNow')).toBe(
      'Dechrau nawr'
    )
  })

  test('Should mark text whose Welsh is awaited', () => {
    expect(
      translate('cy', 'reportPackagingData.start.aiAssistant.heading')
    ).toBe('Using an AI assistant (welsh)')
  })

  test('Should return the key when no language has it', () => {
    expect(translate('cy', 'reportPackagingData.start.missing')).toBe(
      'reportPackagingData.start.missing'
    )
  })

  test('Should return the key when it goes past a text', () => {
    expect(translate('en', 'reportPackagingData.start.startNow.text')).toBe(
      'reportPackagingData.start.startNow.text'
    )
  })

  test('Should not match names every object inherits', () => {
    expect(translate('en', 'reportPackagingData.start.constructor')).toBe(
      'reportPackagingData.start.constructor'
    )
  })

  test.each(['fr', '../en', undefined])(
    'Should use English for the unsupported locale %s',
    (locale) => {
      expect(translate(locale, 'reportPackagingData.start.startNow')).toBe(
        'Start now'
      )
    }
  )

  test('Should return the key when it names a group rather than a text', () => {
    expect(translate('en', 'reportPackagingData.start')).toBe(
      'reportPackagingData.start'
    )
  })
})

describe('#pageI18n', () => {
  test('Should translate keys within the page', () => {
    const t = pageI18n('cy', 'reportPackagingData.start')

    expect(t('beforeYouStart')).toBe('Cyn ichi ddechrau')
  })
})

describe('#hasTranslation', () => {
  test('Should be true for a key that has text', () => {
    expect(hasTranslation('reportPackagingData.periods.2026-H1')).toBe(true)
  })

  test.each([
    ['a key that is not there', 'reportPackagingData.periods.2099-H1'],
    ['a key that holds other keys', 'reportPackagingData.periods'],
    ['a key off the prototype', 'reportPackagingData.constructor']
  ])('Should be false for %s', (_, key) => {
    expect(hasTranslation(key)).toBe(false)
  })
})

describe('locale files', () => {
  const readLocale = (locale) =>
    JSON.parse(readFileSync(path.join(localesPath, `${locale}.json`), 'utf-8'))
  const en = keysOf(readLocale('en'))
  const cy = keysOf(readLocale('cy'))

  test('Should have Welsh, or a "(welsh)" placeholder, for every English key', () => {
    expect(en.filter((key) => !cy.includes(key))).toEqual([])
  })

  test('Should not have Welsh for a key that has no English', () => {
    expect(cy.filter((key) => !en.includes(key))).toEqual([])
  })
})

describe('text used in templates', () => {
  const templatesPath = path.resolve(localesPath, '..')

  function templateFiles(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const entryPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        return templateFiles(entryPath)
      }
      return entry.name.endsWith('.njk') ? [entryPath] : []
    })
  }

  // t() shows the key itself when there is no text for it, so a mistyped key would reach the page.
  const keys = templateFiles(templatesPath).flatMap((file) =>
    [
      ...readFileSync(file, 'utf-8').matchAll(/\bt\(locale, (["'])([^"']+)\1/g)
    ].map(([, , key]) => key)
  )

  test('Should find the keys the layouts use, in either kind of quotes', () => {
    expect(keys).toContain('common.skipLink')
    expect(keys).toContain('common.nav.account')
  })

  test('Should have English for every key a template uses', () => {
    expect(keys.filter((key) => !hasTranslation(key))).toEqual([])
  })
})
