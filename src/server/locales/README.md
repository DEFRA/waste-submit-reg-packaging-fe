# Locales

`en.json` and `cy.json` hold the text of the pages that can be shown in Welsh. `common` holds the text of the page
template (`layouts/page.njk`), which templates show with the `t(locale, "<key>")` global. Controllers look text up with
`translate()` or `pageI18n()` from `src/server/common/helpers/i18n/translate.js`.

Every key in `en.json` must be in `cy.json` (a test checks). Where the Welsh hasn't been supplied yet, `cy.json` has the
English followed by ` (welsh)`, for example `"Packaging EPR (welsh)"`, so the Welsh page shows plainly what still needs
translating. Replace those with the translators' Welsh as it arrives.

Don't write Welsh by hand. Only add Welsh supplied by the team's translators, or copied from an approved source where the
English and its place on the page match exactly.

## Where the Welsh came from

| Key                                                                                   | Source                                                                                                                    |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `common.*` (service name, navigation, skip link, Beta banner, language label, footer) | waste-obligations-frontend, `src/server/locales/cy.json` `common.*`: the same text in the same place in the page template |
| `reportPackagingData.start.pageTitle`                                                 | epr-packaging-frontend, `FileUploadSubLanding.cy.resx` `report_packaging_data` (the same page in .NET)                    |
| `reportPackagingData.start.heading`                                                   | as above                                                                                                                  |
| `reportPackagingData.start.beforeYouStart`                                            | `FileUploadSubLanding.cy.resx` `before_you_start`                                                                         |
| `reportPackagingData.start.readTheGuidanceOn`                                         | `FileUploadSubLanding.cy.resx` `read_the_guidance_on`                                                                     |
| `reportPackagingData.start.startNow`                                                  | `FileUploadSubLanding.cy.resx` `start_now`                                                                                |

## Awaiting Welsh

These keys have `(welsh)` placeholders (SUB-437):

- `reportPackagingData.periods.2026-H1`
- `reportPackagingData.start.breadcrumbPackagingEpr`
- `reportPackagingData.start.guidanceLinks.*`: the .NET page's CSV link says "(opens in a new window)", so its Welsh
  doesn't match ours, which says "(opens in a new tab)"
- `reportPackagingData.start.aiAssistant.*`

## Not translated yet

- The language toggle names each language in its own language ("English", "Cymraeg") in both languages, as GOV.UK
  advises. waste-obligations-frontend shows "Saesneg" for English on Welsh pages.
- The service name in the template is "Riportio data pecynwaith" (from waste-obligations-frontend), but the start
  page's heading is "Rhoi gwybod am ddata pecynwaith" (from the .NET page). The translators should pick one.
- Pages other than the start page are still English only: their text isn't in these files yet.
