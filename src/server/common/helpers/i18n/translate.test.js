import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { pageI18n, translate } from './translate.js'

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

  test('Should fall back to English while the Welsh is awaited', () => {
    expect(
      translate('cy', 'reportPackagingData.start.aiAssistant.heading')
    ).toBe('Using an AI assistant')
  })

  test('Should return the key when no language has it', () => {
    expect(translate('cy', 'reportPackagingData.start.missing')).toBe(
      'reportPackagingData.start.missing'
    )
  })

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

describe('locale files', () => {
  test('Should not have Welsh for a key that has no English', () => {
    const en = keysOf(
      JSON.parse(readFileSync(path.join(localesPath, 'en.json'), 'utf-8'))
    )
    const cy = keysOf(
      JSON.parse(readFileSync(path.join(localesPath, 'cy.json'), 'utf-8'))
    )

    expect(cy.filter((key) => !en.includes(key))).toEqual([])
  })
})
