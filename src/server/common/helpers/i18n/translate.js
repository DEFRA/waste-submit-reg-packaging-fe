import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  normaliseLocale
} from './locales.js'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const localesPath = path.resolve(dirname, '../../../locales')
const dictionaries = {}

function loadDictionary(locale) {
  dictionaries[locale] ??= JSON.parse(
    readFileSync(path.join(localesPath, `${locale}.json`), 'utf-8')
  )

  return dictionaries[locale]
}

function getNestedValue(dictionary, key) {
  return key
    .split('.')
    .reduce(
      (value, part) =>
        value !== null &&
        typeof value === 'object' &&
        Object.hasOwn(value, part)
          ? value[part]
          : undefined,
      dictionary
    )
}

function interpolate(template, params) {
  return template.replaceAll(/\{\{(\w+)\}\}/g, (_match, name) =>
    params[name] === undefined || params[name] === null
      ? ''
      : String(params[name])
  )
}

/**
 * Looks a key up in src/server/locales/<locale>.json. A key missing from the Welsh file falls
 * back to the English text. A key missing from both is returned as it is. An unsupported
 * locale is treated as English.
 *
 * @param {string} locale
 * @param {string} key - dotted, for example `reportPackagingData.start.heading`
 * @param {Record<string, unknown>} [params] - replace `{{name}}` placeholders
 */
export function translate(locale, key, params = {}) {
  // cy-GB and CY are cy: the files are named by the plain lower-case code.
  const dictionary = loadDictionary(
    isSupportedLocale(locale) ? normaliseLocale(locale) : DEFAULT_LOCALE
  )
  const value =
    getNestedValue(dictionary, key) ??
    getNestedValue(loadDictionary(DEFAULT_LOCALE), key)

  return typeof value === 'string' ? interpolate(value, params) : key
}

/**
 * Whether there is text for a key. `translate` returns the key itself when there is none, which
 * suits a missed label but not a heading built from a value in the URL: check this first.
 *
 * @param {string} key - dotted, for example `reportPackagingData.periods.2026-H1`
 */
export function hasTranslation(key) {
  return typeof getNestedValue(loadDictionary(DEFAULT_LOCALE), key) === 'string'
}

/**
 * A translate function for one page's keys.
 *
 * @param {string} locale
 * @param {string} pageKey - for example `reportPackagingData.start`
 */
export function pageI18n(locale, pageKey) {
  return (key, params = {}) => translate(locale, `${pageKey}.${key}`, params)
}
