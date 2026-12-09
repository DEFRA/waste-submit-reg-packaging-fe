import { getLocale } from '#/server/common/helpers/i18n/get-locale.js'
import {
  hasTranslation,
  pageI18n,
  translate
} from '#/server/common/helpers/i18n/translate.js'
import { withForwardedPrefix } from '#/server/common/helpers/proxy/forwarded-prefix.js'
import { JOURNEY_SESSION_KEY } from './controller.js'
import { dataPeriodTextKey } from './data-period.js'
import {
  REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH,
  REPORT_PACKAGING_DATA_PATH,
  REPORT_PACKAGING_DATA_UPLOAD_SUCCESS_PATH
} from './paths.js'

/**
 * The end of the submit packaging data journey: "Check your upload", where the producer submits
 * their packaging data to the regulator, then "Packaging report submitted".
 *
 * Both pages need a data period chosen in this session (the start page sets it). Without one,
 * they send the user back to choose a period. A redirect is given this service's own path: the
 * forwarded prefix is added for every redirect in one place (plugins/forwarded-prefix-redirects.js).
 */

/** The journey's data period, if the session has one this service has text for. */
function journeyPeriodTextKey(request) {
  const code = request.yar.get(JOURNEY_SESSION_KEY)?.dataCollectionPeriod
  const textKey = code ? dataPeriodTextKey(code) : undefined

  return textKey && hasTranslation(textKey) ? textKey : undefined
}

/**
 * "Check your upload". A PLACEHOLDER until SUB-440 builds the page and SUB-461 its declaration
 * and submission: for now it only has the "Submit packaging data" button, which goes on to the
 * success page without sending anything to the backend.
 */
export const reportPackagingDataCheckYourAnswersController = {
  handler(request, h) {
    const periodTextKey = journeyPeriodTextKey(request)

    if (!periodTextKey) {
      return h.redirect(REPORT_PACKAGING_DATA_PATH)
    }

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.checkYourAnswers')

    return h.view('report-packaging-data/check-your-answers', {
      htmlLang: locale,
      pageTitle: t('pageTitle'),
      heading: t('heading'),
      caption: translate(locale, periodTextKey),
      formAction: withForwardedPrefix(
        request,
        REPORT_PACKAGING_DATA_CHECK_YOUR_ANSWERS_PATH
      ),
      buttonText: t('submitPackagingData'),
      preventDoubleClick: true
    })
  }
}

/**
 * Submits the packaging data. A PLACEHOLDER until SUB-461: it only records in the session that
 * the journey's packaging data was submitted, so the success page can be shown.
 */
export const reportPackagingDataSubmitController = {
  handler(request, h) {
    const journey = request.yar.get(JOURNEY_SESSION_KEY)

    if (!journeyPeriodTextKey(request)) {
      return h.redirect(REPORT_PACKAGING_DATA_PATH)
    }

    request.yar.set(JOURNEY_SESSION_KEY, { ...journey, submitted: true })

    return h.redirect(REPORT_PACKAGING_DATA_UPLOAD_SUCCESS_PATH)
  }
}

/**
 * "Packaging report submitted": the producer has submitted their packaging data for the period
 * and is told what happens next. The page can be shown in Welsh.
 *
 * The design's "We have sent you a confirmation email." is left out until the service sends one.
 */
export const reportPackagingDataUploadSuccessController = {
  handler(request, h) {
    const periodTextKey = journeyPeriodTextKey(request)

    if (!periodTextKey || !request.yar.get(JOURNEY_SESSION_KEY)?.submitted) {
      return h.redirect(REPORT_PACKAGING_DATA_PATH)
    }

    const locale = getLocale(request)
    const t = pageI18n(locale, 'reportPackagingData.uploadSuccess')
    const reportPackagingDataHref = withForwardedPrefix(
      request,
      REPORT_PACKAGING_DATA_PATH
    )

    return h.view('report-packaging-data/upload-success', {
      htmlLang: locale,
      pageTitle: t('pageTitle'),
      // A confirmation: no trail back into a journey that is over.
      showBreadcrumbs: false,
      panelTitle: t('heading'),
      period: translate(locale, periodTextKey),
      whatHappensNext: t('whatHappensNext'),
      sentToRegulator: t('sentToRegulator'),
      viewStatus: {
        text: t('viewStatus'),
        linkText: t('viewStatusLink'),
        href: reportPackagingDataHref
      },
      regulatorMustApprove: t('regulatorMustApprove'),
      returnToReportPackagingData: {
        text: t('returnToReportPackagingData'),
        href: reportPackagingDataHref
      }
    })
  }
}
