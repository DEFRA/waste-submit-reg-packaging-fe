import { translate } from '#/server/common/helpers/i18n/translate.js'

const govukRebrand = true

/**
 * Translates a key in templates, for example `t(locale, "common.nav.home")`. The same as
 * waste-obligations-frontend's `t` global.
 *
 * @param {string} locale
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 */
function t(locale, key, params = {}) {
  return translate(locale, key, params)
}

export { govukRebrand, t }
