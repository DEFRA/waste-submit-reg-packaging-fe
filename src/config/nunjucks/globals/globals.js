import { translate } from '#/server/common/helpers/i18n/translate.js'

const govukRebrand = true

/**
 * Text from src/server/locales, for templates: `{{ t(locale, "common.nav.back") }}`. `locale` is in
 * every page's context.
 *
 * @param {string} locale
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 */
function t(locale, key, params = {}) {
  return translate(locale, key, params)
}

export { govukRebrand, t }
