import Joi from 'joi'
import { config } from '#/config/config.js'
import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import { redirectWithLocale } from '#/server/common/helpers/i18n/locale-url.js'
import { translate } from '#/server/common/helpers/i18n/translate.js'
import { isSafeRedirect } from '#/server/common/helpers/is-safe-redirect.js'
import { updatePolicy } from '#/server/common/helpers/cookie-policy-manager.js'
import { pageQuery } from '#/server/common/helpers/validation/page-parameters.js'

export const cookiePolicyController = {
  method: 'GET',
  path: '/cookies',
  options: {
    validate: {
      query: pageQuery({
        updated: Joi.boolean().default(false)
      })
    }
  },
  handler: function (request, h) {
    const locale = getLocale(request)

    return h.view('cookies/policy', {
      pageTitle: translate(locale, 'cookies.pageTitle'),
      ...cookiesModel(
        locale,
        request.query.updated,
        request.state[config.get('cookieConsent.name')]
      )
    })
  }
}

export const updateCookiePreferencesController = {
  method: 'POST',
  path: '/cookies',
  options: {
    validate: {
      payload: Joi.object().keys({
        analytics: Joi.boolean().required(),
        async: Joi.boolean().default(false),
        returnUrl: Joi.string().allow('').max(2000).optional()
      })
    }
  },
  handler: function (request, h) {
    const payload = request.payload

    updatePolicy(request, h, payload.analytics)

    // Async mode — return JSON for the XHR request from client-side JS
    if (payload.async) {
      return h.response({ message: 'success' })
    }

    // Synchronous mode from banner — redirect back to the original page, in the same language
    if (isSafeRedirect(payload.returnUrl)) {
      return redirectWithLocale(h, request, payload.returnUrl)
    }

    // Synchronous mode from preferences page — redirect back with ?updated=true
    // so the browser lands on a GET, preventing the ERR_CACHE_MISS / form
    // resubmit dialog when the user later clicks Back.
    return redirectWithLocale(h, request, '/cookies?updated=true')
  }
}

export function cookiesModel(locale, updated, cookiesPolicy = {}) {
  return {
    // The Google Analytics cookies the page lists. Their names are the cookies' own.
    analyticsCookies: [
      {
        name: '_ga',
        purpose: translate(locale, 'cookies.gaPurpose'),
        expires: translate(locale, 'cookies.twoYears')
      },
      {
        name: '_ga_<container-id>',
        purpose: translate(locale, 'cookies.gaContainerPurpose'),
        expires: translate(locale, 'cookies.twoYears')
      }
    ],
    analytics: {
      idPrefix: 'analytics',
      name: 'analytics',
      fieldset: {
        legend: {
          text: translate(locale, 'cookies.analyticsQuestion'),
          classes: 'govuk-fieldset__legend--s'
        }
      },
      items: [
        {
          value: true,
          text: translate(locale, 'common.yes'),
          checked: cookiesPolicy.analytics
        },
        {
          value: false,
          text: translate(locale, 'common.no'),
          checked: !cookiesPolicy.analytics
        }
      ]
    },
    updated
  }
}

export const cookies = {
  plugin: {
    name: 'cookies',
    register(server) {
      server.route([cookiePolicyController, updateCookiePreferencesController])
    }
  }
}
