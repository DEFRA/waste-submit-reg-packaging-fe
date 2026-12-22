# Locales

`en.json` and `cy.json` hold all the text the pages show. Controllers look text up with
`translate(locale, 'a.full.key')` from `src/server/common/helpers/i18n/translate.js`, and templates with
`t(locale, "a.full.key")`. `common` holds the layout's text: header, footer, cookie banner and phase banner.
`npm run lint` fails on text written in a page instead, and on a key missing from either file (README, "Adding text").

How a page chooses and keeps its language is in the README's "Welsh / English" section.

To change text, edit the English in `en.json` and the Welsh in `cy.json`, under the same key.

Every key in `en.json` must be in `cy.json` (lint and the unit tests check). Where the Welsh hasn't been supplied yet,
`cy.json` has the English followed by ` (welsh)`, for example `"Packaging EPR (welsh)"`, so the Welsh page shows plainly
what still needs translating. Replace those with the translators' Welsh as it arrives.

Don't write Welsh by hand. Only add Welsh supplied by the team's translators, or copied from an approved source where the
English and its place on the page match exactly.

## Where the Welsh came from

| Key                                                                                                                                                                                                                                  | Source                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `reportPackagingData.start.pageTitle`                                                                                                                                                                                                | epr-packaging-frontend, `FileUploadSubLanding.cy.resx` `report_packaging_data` (the same page in .NET)              |
| `reportPackagingData.start.heading`                                                                                                                                                                                                  | as above                                                                                                            |
| `reportPackagingData.start.beforeYouStart`                                                                                                                                                                                           | `FileUploadSubLanding.cy.resx` `before_you_start`                                                                   |
| `reportPackagingData.start.readTheGuidanceOn`                                                                                                                                                                                        | `FileUploadSubLanding.cy.resx` `read_the_guidance_on`                                                               |
| `reportPackagingData.start.startNow`                                                                                                                                                                                                 | `FileUploadSubLanding.cy.resx` `start_now`                                                                          |
| `reportPackagingData.submitted.whatHappensNext`                                                                                                                                                                                      | `FileUploadSubmissionConfirmation.cy.resx` `what_happens_next`                                                      |
| `common.skipLink`, `common.nav.home`, `.back`, `.signOut`, `common.languageSwitcher.*`, `common.footer.*`                                                                                                                            | waste-packaging-regulators-fe, `src/server/locales/cy.json`, the same keys (the same layout text)                   |
| `common.continue`, `common.yes`, `common.no`, `common.errorPrefix`                                                                                                                                                                   | waste-packaging-regulators-fe `cy.json`, the same keys                                                              |
| `home.pageTitle`, `.heading`, `.caption`; `about.pageTitle`, `.heading`, `.caption`                                                                                                                                                  | waste-packaging-regulators-fe `cy.json`, the same keys (the captions are the service's name, the same in both)      |
| `cookies.pageTitle`, `.successHeading`, `.intro1`, `.essentialHeading`, `.essentialIntro`, `.essentialTableHeading`, `.tableName`, `.tablePurpose`, `.tableExpires`, `.analyticsTableHeading`, `.analyticsQuestion`, `.saveSettings` | waste-packaging-regulators-fe `cy.json`, the same keys (the same cookies page)                                      |
| `cookies.oneYear`                                                                                                                                                                                                                    | waste-packaging-regulators-fe `cy.json` `cookies.analyticsGaStringExpires` (a cookie's expiry, "1 year")            |
| `reportPackagingData.periodList.status`                                                                                                                                                                                              | waste-packaging-regulators-fe `cy.json` `certificatesOfCompliance.report.columns.status` (a table's Status column)  |
| `common.cookieBanner.*` except `hideMessage`                                                                                                                                                                                         | waste-packaging-regulators-fe `cy.json` `common.cookieBanner` (their English uses curly apostrophes, ours straight) |

## Awaiting Welsh

These keys have `(welsh)` placeholders (SUB-437):

- `reportPackagingData.periods.2026-H1`
- `reportPackagingData.start.breadcrumbPackagingEpr`
- `reportPackagingData.upload.*`, `reportPackagingData.checkingFile.*` and `reportPackagingData.checkYourAnswers.*`
  (SUB-432), and `reportPackagingData.checkPackagingDataError.*` (SUB-454): the text is the prototype's, which has
  no Welsh. The exception is `upload.errors.82`, whose English and Welsh are the .NET service's for that error code
- `reportPackagingData.submitted.*`, except `whatHappensNext`, for the same reason
- `reportPackagingData.start.guidanceLinks.*`: the .NET page's CSV link says "(opens in a new window)", so its Welsh
  doesn't match ours, which says "(opens in a new tab)"
- `reportPackagingData.start.aiAssistant.*`
- `common.serviceName`, `common.phaseBanner.*` and `common.cookieBanner.hideMessage` (SUB-450): the regulators'
  service has none of these. Its banner says "Hide cookie message" where ours says "Hide this message".
- `common.serviceNavigation.*`, `common.breadcrumbs.label` and `common.errorMessageHidden` (SUB-450): the GOV.UK
  components' own labels, which would otherwise be their English defaults. Neither GOV.UK Frontend nor the regulators' service has Welsh for them.
- `common.dateTime.am` and `.pm`: Intl gives English am and pm for Welsh too, so they come from the locale files.
- `common.nav.account`, `errors.*`, `home.backendServices`, `.healthy`, `.unavailable`, the rest of `cookies.*`, and
  `reportPackagingData.periodList.*` other than `status` (SUB-450): text that was written in the pages until it moved
  into the locale files, which lint now requires. No approved Welsh matches it.
- `reportPackagingData.statuses.*`, `.reportNow` and `.viewSubmission` (SUB-461): no approved Welsh matches it.
