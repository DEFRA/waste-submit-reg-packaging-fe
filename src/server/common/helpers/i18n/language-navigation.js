import { translate } from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'

/**
 * The items for GOV.UK Frontend's language navigation: English and Cymraeg, each named in its
 * own language. Each link is the current page with `lang` set, keeping its other query
 * parameters.
 *
 * @param {import('@hapi/hapi').Request} request
 * @param {'en' | 'cy'} locale - the page's current language
 */
export function buildLanguageNavigationItems(request, locale) {
  const path = withForwardedPrefix(request, request.path)

  const hrefFor = (lang) => {
    const query = new URLSearchParams(request.url?.search ?? '')
    query.set('lang', lang)

    return `${path}?${query}`
  }

  return [
    {
      text: translate(locale, 'common.languageSwitcher.english'),
      lang: 'en',
      href: hrefFor('en'),
      current: locale === 'en'
    },
    {
      text: translate(locale, 'common.languageSwitcher.welsh'),
      lang: 'cy',
      href: hrefFor('cy'),
      current: locale === 'cy'
    }
  ]
}
