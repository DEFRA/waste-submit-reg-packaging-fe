# Layouts

Chain (outer → inner): `govuk/template.njk` → `layouts/page.njk` → `layouts/main.njk` → `layouts/form.njk` → your view. Each file extends the one outside it and fills the gap that parent left open.

## Which layout to extend

| Kind                                                                                       | Extend             | Fill                      | Examples                                                                                |
| ------------------------------------------------------------------------------------------ | ------------------ | ------------------------- | --------------------------------------------------------------------------------------- |
| **Transactional step** — one question / form in a journey                                  | `layouts/form.njk` | `{% block formContent %}` | `demo/example-question-page.njk`, v101 confirm/upload/check-answers                     |
| **Hub / service page** — dashboard, task list, start, landing, signed-in content           | `layouts/main.njk` | `{% block content %}`     | `home/index.njk`, `about/index.njk`, `demo/example-home-page.njk`, v101 start/task list |
| **Standalone chrome** — only when you must skip the signed-in service menu and beta banner | `layouts/page.njk` | `{% block content %}`     | Rare; prefer `main.njk` for signed-in pages                                             |

`form.njk` already turns the back link on, wraps a two-thirds `<form>`, prints caption/heading, and adds Continue. `main.njk` adds service navigation and the phase banner; it does not print a title — call `appHeading` (or your own h1) in `content`.

## Prefer variables from the controller

Pass through `h.view` before overriding markup. On form steps: `pageTitle`, `heading`, `caption`, `headingMode`, `headingSize`, `formAction`, `formMethod`, `buttonText`, `buttonClasses`, `backLinkHref`, `showBackLink`, `preventDoubleClick`. Breadcrumbs are on by default (`showBreadcrumbs: true` in the global context): a page with no trail gets Home > its `pageTitle`, except `/`, `/report-packaging-data` and pages showing a back link. Pass `breadcrumbs` (at least two items) for a page's own trail, which replaces the back link, or `showBreadcrumbs: false` for none. The English | Cymraeg language toggle is on every page from the global context (`languageNavigationItems`). The page's language is `locale` in the context: `page.njk` sets `<html lang>` from it, so controllers don't pass `htmlLang`. All text comes from `src/server/locales` (`translate(locale, '…')` in controllers, `t(locale, "…")` in templates), never written in a template or controller: `npm run lint` fails otherwise (see the README's "Adding text"). Controllers build links to this service with `localeUrlFor(request, href)` and redirect with `redirectWithLocale`, so a Welsh page's links keep `?lang=cy` (see the README's "Welsh / English"). Controllers supply a real previous-step `backLinkHref`; without one, `page.njk` hides the link. Do not default it to `#`.

**`headingMode`** (form layout owns caption/h1 — pages must not emit `govuk-caption-*` when the layout does):

- `appHeading` (default when `heading` is set) — caption + h1 via `appHeading`
- `legend` — caption only; fieldset legend is the h1 (`isPageHeading`, `govuk-fieldset__legend--` + `headingSize`)
- `none` — neither; page owns the title inside `formContent` (panels, some confirmations)

`headingSize` defaults to `l` and sizes caption and heading together.

## When to override a block

Layouts do not call `super()` — replacing a block drops the parent markup for that name.

| Block                    | Override when                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `formContent`            | Every form step — fields go here under the layout title                                                                                                                                          |
| `formButton`             | Action is not a single Continue (empty the block for no button; or replace for a different control). Prefer `buttonText` / `preventDoubleClick` when only the label or double-click flag changes |
| `content`                | Body of a `main.njk` / `page.njk` page. Do **not** replace `content` on a form page — that removes the form wrapper                                                                              |
| `beforeContent`          | Need neither back link nor breadcrumbs (a `{% set showBackLink = false %}` in the view is overwritten by `form.njk`; pass `showBackLink: false` from the controller, or replace this block)      |
| `govukServiceNavigation` | Different nav links while keeping the beta banner — replace once so the header still has one menu                                                                                                |

Leave header, cookie banner, tag manager, beta banner, footer, icons, stylesheet, and `application.js` in the layouts.

## Related

- Demo journey mapping and per-page override patterns: `src/server/routes/demo/v101-adaptation.md`
- Form layout conventions also live as the comment at the top of `form.njk`
