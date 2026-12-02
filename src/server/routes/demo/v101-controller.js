import {
  v101BaseContext,
  v101Path,
  v101PeriodCaption,
  v101PeriodLabel
} from './v101-shared.js'

function view(request, h, template, extra = {}) {
  return h.view(template, {
    ...v101BaseContext(request),
    ...extra
  })
}

function redirect(request, h, slug) {
  return h.redirect(v101Path(request, slug))
}

function getHandler(template, contextFn) {
  return {
    handler(request, h) {
      return view(request, h, template, contextFn?.(request) ?? {})
    }
  }
}

export const v101PageSlugs = [
  'producer-dashboard',
  'report-packaging',
  'start',
  'confirm-period',
  'packaging-report-upload',
  'checking-packaging-data-file',
  'packaging-report-template-error',
  'check-packaging-data-error',
  'check-packaging-data-error-list',
  'check-packaging-data-advisory-list',
  'summary-of-uploads',
  'check-your-answers',
  'upload-success',
  'file-not-submitted',
  'awaiting-approval',
  'awaiting-payment',
  'resubmission-task-list',
  'resubmission-fee',
  'resub-how-to-pay',
  'resub-pay-bank',
  'resub-pay-bank-made',
  'resub-pay-card',
  'resub-pay-cheque',
  'resub-pay-phone',
  'resub-submit',
  'resub-submitted',
  'you-do-not-need-to-resubmit',
  'history',
  'email-accepted',
  'email-rejected'
]

export const v101ProducerDashboardController = getHandler(
  'demo/v101-producer-dashboard',
  (request) => ({
    pageTitle: 'Report packaging data',
    startHref: v101Path(request, 'start'),
    reportPackagingHref: v101Path(request, 'report-packaging')
  })
)

export const v101ReportPackagingController = getHandler(
  'demo/v101-report-packaging',
  (request) => ({
    pageTitle: 'Report packaging data',
    showBreadcrumbs: true,
    breadcrumbs: [
      { text: 'Waste & Circular Economy', href: '#' },
      { text: 'EPR for packaging' }
    ],
    startHref: v101Path(request, 'start'),
    historyHref: v101Path(request, 'history')
  })
)

export const v101StartController = getHandler('demo/v101-start', (request) => ({
  pageTitle: `Report packaging data for ${v101PeriodLabel}`,
  confirmPeriodHref: v101Path(request, 'confirm-period')
}))

export const v101ConfirmPeriodController = {
  handler(request, h) {
    if (request.method === 'post') {
      return redirect(request, h, 'packaging-report-upload')
    }

    return view(request, h, 'demo/v101-confirm-period', {
      pageTitle: `Do you want to report packaging data for ${v101PeriodLabel}?`,
      headingMode: 'legend',
      backLinkHref: v101Path(request, 'start'),
      formAction: v101Path(request, 'confirm-period')
    })
  }
}

export const v101PackagingReportUploadController = {
  handler(request, h) {
    if (request.method === 'post') {
      return redirect(request, h, 'checking-packaging-data-file')
    }

    return view(request, h, 'demo/v101-packaging-report-upload', {
      pageTitle: 'Report your packaging data',
      headingMode: 'none',
      backLinkHref: v101Path(request, 'start'),
      formAction: v101Path(request, 'packaging-report-upload')
    })
  }
}

export const v101CheckingPackagingDataFileController = getHandler(
  'demo/v101-checking-packaging-data-file',
  (request) => {
    const autoRedirect = request.query.redirect !== 'off'
    return {
      pageTitle: 'Checking packaging data file',
      heading: 'Checking packaging data file',
      showBackLink: false,
      autoRedirect,
      nextHref: v101Path(
        request,
        request.query.next || 'summary-of-uploads'
      )
    }
  }
)

export const v101PackagingReportTemplateErrorController = getHandler(
  'demo/v101-packaging-report-template-error',
  (request) => ({
    pageTitle: 'Check your packaging file',
    headingMode: 'none',
    showBackLink: false,
    formAction: v101Path(request, 'packaging-report-upload')
  })
)

export const v101CheckPackagingDataErrorController = getHandler(
  'demo/v101-check-packaging-data-error',
  (request) => ({
    pageTitle: 'Your file cannot be processed',
    headingMode: 'none',
    backLinkHref: v101Path(request, 'packaging-report-upload'),
    hasAdvisories: request.query.advisories !== 'none',
    errorListHref: v101Path(request, 'check-packaging-data-error-list'),
    advisoryListHref: v101Path(request, 'check-packaging-data-advisory-list')
  })
)

export const v101CheckPackagingDataErrorListController = getHandler(
  'demo/v101-check-packaging-data-error-list',
  (request) => ({
    pageTitle: 'Packaging data errors',
    headingMode: 'none',
    backLinkHref: v101Path(request, 'check-packaging-data-error'),
    errorListBackHref: v101Path(request, 'check-packaging-data-error')
  })
)

export const v101CheckPackagingDataAdvisoryListController = getHandler(
  'demo/v101-check-packaging-data-advisory-list',
  (request) => ({
    pageTitle: 'Packaging data warnings',
    headingMode: 'none',
    backLinkHref: v101Path(request, 'check-packaging-data-error'),
    errorSummaryHref: v101Path(request, 'check-packaging-data-error')
  })
)

export const v101SummaryOfUploadsController = {
  handler(request, h) {
    if (request.method === 'post') {
      const decision = request.payload?.['summary-decision']
      return redirect(
        request,
        h,
        decision === 'no' ? 'file-not-submitted' : 'check-your-answers'
      )
    }

    return view(request, h, 'demo/v101-summary-of-uploads', {
      pageTitle: 'Submit packaging data file',
      headingMode: 'none',
      backLinkHref: v101Path(request, 'packaging-report-upload'),
      formAction: v101Path(request, 'summary-of-uploads')
    })
  }
}

export const v101CheckYourAnswersController = {
  handler(request, h) {
    const role = request.query.role || 'approved-person'
    const isBasicTeamMember = role === 'basic-team-member'
    const canSubmit = role === 'approved-person' || role === 'delegated-person'

    if (request.method === 'post' && canSubmit) {
      return redirect(request, h, 'upload-success')
    }

    return view(request, h, 'demo/v101-check-your-answers', {
      pageTitle: isBasicTeamMember ? 'Ready for submission' : 'Check and submit',
      heading: 'Check your upload',
      backLinkHref: v101Path(request, 'summary-of-uploads'),
      formAction: v101Path(request, 'check-your-answers'),
      isBasicTeamMember,
      canSubmit,
      buttonText: 'Submit packaging data',
      preventDoubleClick: canSubmit
    })
  }
}

export const v101UploadSuccessController = getHandler(
  'demo/v101-upload-success',
  (request) => ({
    pageTitle: 'Packaging data submitted',
    headingMode: 'none',
    showBackLink: false
  })
)

export const v101FileNotSubmittedController = getHandler(
  'demo/v101-file-not-submitted',
  (request) => ({
    pageTitle: 'File not submitted',
    heading: 'File not uploaded',
    showBackLink: false
  })
)

export const v101AwaitingApprovalController = getHandler(
  'demo/v101-awaiting-approval',
  () => ({
    pageTitle: 'Awaiting approval',
    headingMode: 'none',
    showBackLink: false
  })
)

export const v101AwaitingPaymentController = getHandler(
  'demo/v101-awaiting-payment',
  () => ({
    pageTitle: 'Awaiting payment',
    headingMode: 'none',
    showBackLink: false
  })
)

export const v101ResubmissionTaskListController = getHandler(
  'demo/v101-resubmission-task-list',
  (request) => ({
    pageTitle: 'Resubmit packaging data',
    resubFeeHref: v101Path(request, 'resubmission-fee'),
    resubSubmitHref: v101Path(request, 'resub-submit')
  })
)

export const v101ResubmissionFeeController = getHandler(
  'demo/v101-resubmission-fee',
  (request) => ({
    pageTitle: 'Packaging data resubmission fee due',
    heading: 'Packaging data resubmission fee due',
    backLinkHref: v101Path(request, 'check-your-answers'),
    formAction: v101Path(request, 'resubmission-fee'),
    awaitingPaymentHref: v101Path(request, 'awaiting-payment'),
    resubHowToPayHref: v101Path(request, 'resub-how-to-pay')
  })
)

export const v101ResubHowToPayController = getHandler(
  'demo/v101-resub-how-to-pay',
  (request) => ({
    pageTitle: 'How to pay your resubmission fee',
    heading: 'How to pay your resubmission fee',
    backLinkHref: v101Path(request, 'resubmission-fee'),
    formAction: v101Path(request, 'resub-how-to-pay'),
    payBankHref: v101Path(request, 'resub-pay-bank'),
    payCardHref: v101Path(request, 'resub-pay-card'),
    payChequeHref: v101Path(request, 'resub-pay-cheque'),
    payPhoneHref: v101Path(request, 'resub-pay-phone')
  })
)

export const v101ResubPayBankController = getHandler(
  'demo/v101-resub-pay-bank',
  (request) => ({
    pageTitle: 'Pay by bank transfer',
    heading: 'Pay by bank transfer',
    backLinkHref: v101Path(request, 'resub-how-to-pay'),
    formAction: v101Path(request, 'resub-pay-bank-made')
  })
)

export const v101ResubPayBankMadeController = getHandler(
  'demo/v101-resub-pay-bank-made',
  (request) => ({
    pageTitle: 'What to do after you have paid',
    heading: 'What to do after you have paid',
    backLinkHref: v101Path(request, 'resub-pay-bank'),
    formAction: v101Path(request, 'resubmission-task-list')
  })
)

export const v101ResubPayCardController = getHandler(
  'demo/v101-resub-pay-card',
  (request) => ({
    pageTitle: 'Pay by card',
    heading: 'Pay by card',
    backLinkHref: v101Path(request, 'resub-how-to-pay'),
    formAction: v101Path(request, 'upload-success')
  })
)

export const v101ResubPayChequeController = getHandler(
  'demo/v101-resub-pay-cheque',
  (request) => ({
    pageTitle: 'Pay by cheque',
    heading: 'Pay by cheque',
    backLinkHref: v101Path(request, 'resub-how-to-pay')
  })
)

export const v101ResubPayPhoneController = getHandler(
  'demo/v101-resub-pay-phone',
  (request) => ({
    pageTitle: 'Pay by phone',
    heading: 'Pay by phone',
    backLinkHref: v101Path(request, 'resub-how-to-pay')
  })
)

export const v101ResubSubmitController = getHandler(
  'demo/v101-resub-submit',
  (request) => ({
    pageTitle: 'Submit resubmission',
    heading: 'Submit resubmission',
    backLinkHref: v101Path(request, 'resubmission-task-list'),
    formAction: v101Path(request, 'resub-submitted')
  })
)

export const v101ResubSubmittedController = getHandler(
  'demo/v101-resub-submitted',
  () => ({
    pageTitle: 'Resubmission submitted',
    headingMode: 'none',
    showBackLink: false
  })
)

export const v101YouDoNotNeedToResubmitController = getHandler(
  'demo/v101-you-do-not-need-to-resubmit',
  () => ({
    pageTitle: 'You do not need to resubmit',
    headingMode: 'none',
    showBackLink: false
  })
)

export const v101HistoryController = getHandler('demo/v101-history', (request) => ({
  pageTitle: 'Packaging data submission history',
  showBackLink: true,
  backLinkHref: v101Path(request, 'report-packaging'),
  reportPackagingHref: v101Path(request, 'report-packaging')
}))

export const v101EmailAcceptedController = getHandler(
  'demo/v101-email-accepted',
  () => ({
    pageTitle: 'Email — packaging data accepted'
  })
)

export const v101EmailRejectedController = getHandler(
  'demo/v101-email-rejected',
  () => ({
    pageTitle: 'Email — packaging data rejected'
  })
)

export const v101ControllersBySlug = {
  'producer-dashboard': v101ProducerDashboardController,
  'report-packaging': v101ReportPackagingController,
  start: v101StartController,
  'confirm-period': v101ConfirmPeriodController,
  'packaging-report-upload': v101PackagingReportUploadController,
  'checking-packaging-data-file': v101CheckingPackagingDataFileController,
  'packaging-report-template-error': v101PackagingReportTemplateErrorController,
  'check-packaging-data-error': v101CheckPackagingDataErrorController,
  'check-packaging-data-error-list': v101CheckPackagingDataErrorListController,
  'check-packaging-data-advisory-list':
    v101CheckPackagingDataAdvisoryListController,
  'summary-of-uploads': v101SummaryOfUploadsController,
  'check-your-answers': v101CheckYourAnswersController,
  'upload-success': v101UploadSuccessController,
  'file-not-submitted': v101FileNotSubmittedController,
  'awaiting-approval': v101AwaitingApprovalController,
  'awaiting-payment': v101AwaitingPaymentController,
  'resubmission-task-list': v101ResubmissionTaskListController,
  'resubmission-fee': v101ResubmissionFeeController,
  'resub-how-to-pay': v101ResubHowToPayController,
  'resub-pay-bank': v101ResubPayBankController,
  'resub-pay-bank-made': v101ResubPayBankMadeController,
  'resub-pay-card': v101ResubPayCardController,
  'resub-pay-cheque': v101ResubPayChequeController,
  'resub-pay-phone': v101ResubPayPhoneController,
  'resub-submit': v101ResubSubmitController,
  'resub-submitted': v101ResubSubmittedController,
  'you-do-not-need-to-resubmit': v101YouDoNotNeedToResubmitController,
  history: v101HistoryController,
  'email-accepted': v101EmailAcceptedController,
  'email-rejected': v101EmailRejectedController
}
