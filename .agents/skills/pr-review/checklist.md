# Review checklist — waste-submit-reg-packaging-fe

Roughly most-severe first. Each item names where the real pattern lives so you
can compare the change against it.

## 1. Access control and request safety

- **Every new route is authenticated.** New entries in `public-paths.js` need an obvious reason (health, static,
  sign-in callback, error page).
- **POSTs keep CSRF protection.** `@hapi/crumb` is registered globally
  (`src/server/plugins/csrf.js`); flag any `plugins: { crumb: false }` and any
  form template missing the crumb hidden field.
- **No open redirects.** Redirect targets are built from known paths through `locale-url.js` helpers, never from a raw query or payload value
- **Templates escape output.** Nunjucks autoescapes; flag `| safe` on anything
  derived from backend or user data.
- **No sensitive data in logs.** `request.logger` must not log tokens, session
  contents, email addresses or full backend payloads.
- **CSP/security headers** (`src/server/plugins/content-security-policy.js`): any
  loosening (new `unsafe-*`, wildcard hosts) needs justification.

## 2. Domain correctness

- **Dates and numbers** — tests run with `TZ=UTC`; watch for code that only
  passes because of it (BST boundaries, `new Date()` with local-time parsing).

## 3. Backend calls and error handling

- New backend calls go through the service clients in `src/server/services/`, built on
  `base/base-api.service.js` (basic authorisation). No raw
  `fetch`/`undici` calls elsewhere.

## 4. Internationalisation (English and Welsh)

- The internationalisation is optional and highlight any missing in the result
  as **consider**
- Every new user-facing string is a key in **both**
  `src/server/locales/en.json` and `cy.json`. A key in `en` without a `cy`
  counterpart is **consider**. A 'cy' string placeholder (the english value appended with `(welsh)`) is a **consider**. Diff the key sets if locales changed.
- No hard-coded English in controllers or `.njk` templates. Use the locale
  helpers.
- Links and redirects preserve the locale using the helpers in `src/server/common/helpers/i18n/locale-url.js`.

## 5. GOV.UK Frontend and accessibility

- Use `govuk-frontend` macros, not hand-rolled markup.
- Validation errors: an error summary at the top linking to each field, the
  field-level error message, and the page `<title>` prefixed with `Error:`.
- One `h1` per page; page titles follow the existing pattern; back links go
  to the previous step, language selection remains.
- Markup should be semantic - this should help avoid too much nesting. `div`s should be avoided if possible, instead using more meaningful elements.
- CSS should follow govuk [guidelines](https://design-system.service.gov.uk/get-started/production/), including [Block Element Modifier](https://en.bem.info/methodology/css/) (BEM) methodology when naming CSS classes
- Radios, checkboxes and inputs have labels/legends; nothing relies on colour
  alone

## 6. Tests

- New or changed behaviour has a `*.test.js` beside the code. Bug fixes
  include a test that would have failed before.
- Route tests drive the app via `server.inject` and assert on rendered HTML
  and redirects.
- Error paths (backend 4xx/5xx, network failure) and both locales are covered
  where the change touches them.
- No real network calls.

## 7. Config and deployment

- New settings go in the convict schema (`src/config/`) with a `format`,
  `default` and `env` binding, read via `config.get(...)`.
- A new required env var or secret needs a matching change in `cdp-app-config`
  — call it out in the summary so the author can raise it.
- `package.json` changes: exact versions (the repo pins), no runtime use of a
  devDependency, `.nvmrc`/`engines` kept in step.

## 8. Conventions

- Import with the `#` aliases (`#/server/...`, `#/server/services/...`,
  `#/test-helpers/...`), ESM only.
- Comments describe current behaviour, never history ("used to", "replaced").
- Use domain language in domain and mock code
- Remove dead code, leftover `console.log`, commented-out blocks.
- Files should not contain more than 500 lines
- Adhere to clean code and SOLID principles
