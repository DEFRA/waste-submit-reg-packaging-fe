import { rememberQueryLocale } from '#/server/common/helpers/i18n/get-locale.js'

/**
 * Remembers the language chosen with the language toggle (`?lang=cy`) in the session, so later
 * pages are in that language too.
 *
 * This can't happen while the page renders, because the session has already been saved by then.
 * onPostAuth runs once the session is loaded (yar loads it onPreAuth) and before the route
 * validates its query, so the choice is remembered even if the route then rejects the request.
 */
export const locale = {
  plugin: {
    name: 'locale',
    dependencies: ['@hapi/yar'],
    register(server) {
      server.ext('onPostAuth', (request, h) => {
        rememberQueryLocale(request)
        return h.continue
      })
    }
  }
}
