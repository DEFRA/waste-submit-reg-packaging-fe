# v1.0.1 submit packaging data journey — demo adaptation plan

Source: `producer-responsibility-prototype` `app/views/v1-0-1/producer/report-packaging*` and `submit-data-report-packaging.flow.json`.

Demo routes are prefixed with `/demo/v101-` and templates with `v101-`. Existing `example-*` demo pages are unchanged.

## Layout mapping (templates are not modified)

| Prototype layout      | This service layout | Used for                                                             |
| --------------------- | ------------------- | -------------------------------------------------------------------- |
| `layouts/form.html`   | `layouts/form.njk`  | Questions, uploads, check answers, confirmations with a form wrapper |
| `layouts/v1-0-1.html` | `layouts/main.njk`  | Start page, landing, dashboards, email previews, task list           |

## What stays as-is (from `layouts/form.njk`)

- **Grid, form wrapper, crumb field** — all v101 form pages use the layout defaults.
- **Back link** — controlled with `backLinkHref` / `showBackLink` from the controller (same as examples).
- **Caption + heading** — `caption`, `heading`, `headingSize`, and `headingMode` passed from the controller; pages do not render `govuk-caption-*` themselves except where the prototype used `headingMode: "none"` and a period caption inside `formContent`.
- **Default Continue button** — used on confirm period, summary-of-uploads, resubmission fee, and similar pages via controller `formAction` only (no block override).
- **Service chrome** — header, service navigation, phase banner from `layouts/main.njk` / `layouts/page.njk`.

## What is overridden per page

| Pattern                            | Mechanism                                                               | Prototype examples                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| No submit button                   | `{% block formButton %}{% endblock %}`                                  | Spinner, errors, upload-success, file-not-submitted, awaiting-approval, template-error |
| Custom submit label / double-click | `buttonText`, `preventDoubleClick` on controller context                | Check your answers (`Submit packaging data`)                                           |
| Custom submit in content           | `{% block formButton %}{% endblock %}` + `govukButton` in `formContent` | Upload (Upload), check-your-answers when role cannot submit                            |
| Legend as page heading             | `headingMode: "legend"` + radios with `isPageHeading: true`             | Confirm period                                                                         |
| Page-owned title                   | `headingMode: "none"` + h1 in `formContent`                             | Upload, warnings summary, error pages, panel confirmation                              |
| Start button (not in form)         | `layouts/main.njk` + `govukButton` with `isStartButton` in `content`    | Start page                                                                             |
| Spinner redirect                   | Hidden `#loading-redirect` + `v101-loading.js`                          | Checking packaging data file                                                           |
| Breadcrumbs                        | `showBreadcrumbs`, `breadcrumbs` on landing                             | Optional on report-packaging landing                                                   |

## Prototype features not ported (demo-only simplifications)

- Session `data[...]` and setup toggles — replaced with static demo values from the controller (`?role=` on check-your-answers for approver vs basic team member).
- Enhanced file upload (`javascript: true`, drag-and-drop) — standard `govukFileUpload` without JS enhancement.
- `components/return-to-epr` — plain “Return to …” link markup.
- Task lists use GOV.UK Frontend `govukTaskList` (prototype migrated off deprecated `app-task-list`).
- `ai-alert.njk` on error list — “How to fix” shown as body text.
- Client `sessionStorage` scripts on start/landing.

## Happy-path demo POST chain

`confirm-period` → `packaging-report-upload` → `checking-packaging-data-file` → `summary-of-uploads` → `check-your-answers` → `upload-success`. Declining warnings POSTs to `file-not-submitted`.
