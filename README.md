# waste-submit-reg-packaging-fe

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_waste-submit-reg-packaging-fe&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_waste-submit-reg-packaging-fe)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_waste-submit-reg-packaging-fe&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_waste-submit-reg-packaging-fe)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_waste-submit-reg-packaging-fe&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_waste-submit-reg-packaging-fe)

Core delivery platform Node.js Frontend Template.

- [waste-submit-reg-packaging-fe](#waste-submit-reg-packaging-fe)
  - [Requirements](#requirements)
    - [Node.js](#nodejs)
  - [Server-side Caching](#server-side-caching)
  - [Redis](#redis)
  - [Proxy](#proxy)
  - [User sign-in](#user-sign-in)
    - [Signing in locally with the B2C mock](#signing-in-locally-with-the-b2c-mock)
  - [Backend APIs and service-to-service authentication](#backend-apis-and-service-to-service-authentication)
    - [Adding a page](#adding-a-page)
    - [Welsh / English](#welsh--english)
      - [Adding text](#adding-text)
  - [Uploading a packaging file](#uploading-a-packaging-file)
    - [Running the upload locally](#running-the-upload-locally)
  - [Local Development](#local-development)
    - [Setup](#setup)
    - [Git hooks](#git-hooks)
    - [Development](#development)
    - [Production](#production)
    - [Npm scripts](#npm-scripts)
    - [AI code review](#ai-code-review)
      - [Choosing the agent](#choosing-the-agent)
      - [Jira](#jira)
        - [Creating the API token](#creating-the-api-token)
        - [Setting the variables](#setting-the-variables)
      - [Troubleshooting](#troubleshooting)
    - [Update dependencies](#update-dependencies)
    - [Formatting](#formatting)
      - [Windows prettier issue](#windows-prettier-issue)
  - [Docker](#docker)
    - [Development image](#development-image)
    - [Production image](#production-image)
    - [Docker Compose](#docker-compose)
    - [Dependabot](#dependabot)
    - [SonarCloud](#sonarcloud)
  - [Test Suite](#test-suite)
  - [Licence](#licence)
    - [About the licence](#about-the-licence)

## Requirements

### Node.js

Please install Node Version Manager [nvm](https://github.com/creationix/nvm)

To use the correct version of Node.js for this application, via nvm:

```bash
cd waste-submit-reg-packaging-fe
nvm use
```

## Server-side Caching

We use Catbox for server-side caching. By default the service will use CatboxRedis when deployed and CatboxMemory for
local development.
You can override the default behaviour by setting the `SESSION_CACHE_ENGINE` environment variable to either `redis` or
`memory`.

Please note: CatboxMemory (`memory`) is _not_ suitable for production use! The cache will not be shared between each
instance of the service and it will not persist between restarts.

## Redis

Redis is an in-memory key-value store. Every instance of a service has access to the same Redis key-value store similar
to how services might have a database (or MongoDB). All frontend services are given access to a namespaced prefixed that
matches the service name. e.g. `my-service` will have access to everything in Redis that is prefixed with `my-service`.

If your service does not require a session cache to be shared between instances or if you don't require Redis, you can
disable setting `SESSION_CACHE_ENGINE=false` or changing the default value in `src/config/index.js`.

## Proxy

We are using forward-proxy which is set up by default. Services are automatically configured with the proxy environment variables when deployed.

Node.js 24 uses these variables to route outbound HTTP(S) requests through the proxy:

NODE_USE_ENV_PROXY=1
HTTPS_PROXY=...
NO_PROXY=...

No additional proxy configuration is required in the service.

## User sign-in

Users sign in with Azure AD B2C, following the Manage Obligations service
([DEFRA/waste-obligations-frontend](https://github.com/DEFRA/waste-obligations-frontend)). Every page requires
sign-in except `/health`, `/cookies` and the static assets. A signed-out user is sent to `/signin-oidc`, which
redirects to B2C, and is returned to the page they asked for. The session lasts until its cookie expires
(`SESSION_COOKIE_TTL`, four hours by default) or the user selects **Sign out** in the header. `/sign-out` ends the
session here and then at B2C, which returns the user to this service's home page.

| Environment variable         | Value                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------- |
| `AZURE_AD_B2C_INSTANCE`      | e.g. `https://tenant.b2clogin.com`                                              |
| `AZURE_AD_B2C_DOMAIN`        | e.g. `tenant.onmicrosoft.com`                                                   |
| `AZURE_AD_B2C_USER_FLOW`     | e.g. `B2C_1A_EPR_SignUpSignIn`                                                  |
| `AZURE_AD_B2C_CLIENT_ID`     | Client ID of this frontend's B2C app registration                               |
| `AZURE_AD_B2C_CLIENT_SECRET` | Its client secret. A **CDP secret**                                             |
| `AUTH_COOKIE_PASSWORD`       | Encrypts the sign-in state cookie. At least 32 characters. A **CDP secret**     |
| `AUTH_COOKIE_SECURE`         | Defaults to `true` in production. Also makes the redirect URI sent to B2C https |

The B2C app registration needs this service's public `/signin-oidc` URL as a redirect URI, for example
`https://localhost:8018/signin-oidc` for the epr-local-environment HTTPS proxy, or `http://localhost:3000/signin-oidc`
for `npm run dev`. The host comes from the request's `Host` header. Behind a reverse proxy that serves this service
under a path prefix and sends it in `X-Forwarded-Prefix`, the redirect URI includes the prefix, for example
`https://<host>/submit-packaging/signin-oidc`, and sign-out returns the user to `https://<host>/submit-packaging/`.

Until the five `AZURE_AD_B2C_*` settings are set, the service starts and `/health` responds, but sign-in shows an
error page and logs that B2C is not configured.

Tests use `createTestServer()` and `signIn()` from `test-helpers/auth-helper.js`, which sign in a mock user without
B2C.

### Signing in locally with the B2C mock

[epr-local-environment](https://github.com/DEFRA/epr-local-environment) has a mock of Azure AD B2C
(`compose.b2cmock.yml`). It lets you sign in to `npm run dev` without a B2C app registration or the VPN. Start just the
mock:

```bash
# in epr-local-environment
docker compose -f compose.yml -f compose.b2cmock.yml --profile packaging up -d --build --wait b2c-mock
```

Then put this in `.env` (it is git-ignored, and `npm run dev` reads it):

```bash
AZURE_AD_B2C_INSTANCE=https://localhost:8443
AZURE_AD_B2C_DOMAIN=AZDCUSPOC2.onmicrosoft.com
AZURE_AD_B2C_USER_FLOW=B2C_1A_EPR_SignUpSignIn
# The mock checks neither, but sign-in is disabled without them.
AZURE_AD_B2C_CLIENT_ID=b2c-mock-waste-submit-reg-packaging-fe
AZURE_AD_B2C_CLIENT_SECRET=mock-client-secret
```

The mock's certificate is signed by epr-local-environment's development root CA. `@defra/hapi-secure-context`
rebuilds Node's trust store, dropping `NODE_EXTRA_CA_CERTS`, so pass the CA in as a `TRUSTSTORE_*` variable when you
start the service. The path assumes epr-local-environment is cloned next to this repo; change it if yours is elsewhere:

```bash
TRUSTSTORE_EPR_LOCAL_ROOT_CA=$(base64 -i ../epr-local-environment/compose/certs/https/epr-local-root-ca.crt | tr -d '\n') npm run dev
```

Open <http://localhost:3000/report-packaging-data>. You are sent to the mock at `https://localhost:8443`, which lists
the seeded users: pick one whose organisation [the stub](#the-users-organisation) knows, such as POP QUEST LTD (165282). Set `B2CMOCK_AUTO_SELECT_USER_ID` in epr-local-environment's `.env` to skip the
picker.

## Backend APIs and service-to-service authentication

The frontend calls its backend server side (never from the browser), authenticating with an API key sent as HTTP
Basic credentials (`Authorization: Basic base64(clientId:secret)`). This follows the Manage Obligations service
([DEFRA/waste-obligations-frontend](https://github.com/DEFRA/waste-obligations-frontend)). See the backend's README
for the access control list it checks.

| Backend                                                                                   | Config                       | Environment variables                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [waste-submit-reg-packaging-api](https://github.com/DEFRA/waste-submit-reg-packaging-api) | `wasteSubmitRegPackagingApi` | `WASTE_SUBMIT_REG_PACKAGING_API_BASE_URL`, `WASTE_SUBMIT_REG_PACKAGING_API_CLIENT_ID`, `WASTE_SUBMIT_REG_PACKAGING_API_CLIENT_SECRET` |

In CDP:

- The client id, `WasteSubmitRegPackagingFrontend`, is in app config's `defaults.env`, as it is the same in every environment. The base URL is set per environment.
- `WASTE_SUBMIT_REG_PACKAGING_API_CLIENT_SECRET` is a **CDP secret**. It must match the backend's `Acl__Clients__WasteSubmitRegPackagingFrontend__Secret`.

### The user's organisation

Every page of the report packaging data journey acts for the signed-in user's organisation:

1. The ID token's `orgIds` claim has the 6-digit reference numbers of the user's organisations, separated by commas.
2. A route `pre` step, `requireOrganisation` (`src/server/routes/report-packaging-data/organisation.js`), looks the
   organisation up in Waste Organisations by that number, before anything is asked of the packaging API. Each instance
   keeps an organisation for a minute.
3. `producerUser(request)` gives its id, which goes to the packaging API as `X-Organisation-Id`. Give a new page of the
   journey the same `pre` step: `producerUser` fails without it.

The user gets the "Forbidden" error page, and the packaging API isn't called, when the token has no reference number,
when no organisation has it, or when the token has more than one, as there is no page to choose one on yet. If the
lookup itself fails, they get the page for a backend that is down.

| Setting                            | What                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `WASTE_ORGANISATIONS_API_BASE_URL` | Waste Organisations, ending in `/waste-organisations` for the stub. `http://localhost:8086/waste-organisations` locally; no default in CDP |

**The lookup is provisional.** The real service can't be asked by reference number yet, so this is the stub in
[waste-submit-stubs](https://github.com/DEFRA/waste-submit-stubs#waste-organisations), which takes no API key and knows
only its test organisations. To run it locally, next to the backend on 8085:

```bash
docker run --rm -p 8086:8085 -e ASPNETCORE_URLS=http://+:8085 defradigital/waste-submit-stubs:latest
```

### The home page's backend check

The home page calls the backend's authenticated `GET /describe` endpoint. It shows **Healthy** when the backend
accepts our credentials, and **Unavailable** when it is unreachable or refuses them. Each failure is logged as a
warning, and the page still renders.

`/health` never requires authentication and never calls a backend. CDP polls it.

Outside production, the defaults match the backend's `Developer` client (`Developer` / `developer-pwd`) on
`http://localhost:8085`, its default port. In production (CDP) there are no defaults, so a missing setting shows the
backend as **Unavailable** and logs that it is not configured. To run it locally:

```bash
# in waste-submit-reg-packaging-api
dotnet run --project WasteSubmitRegPackagingApi
```

### Adding a page

The "Before you start" page (`src/server/routes/report-packaging-data/`) is the example to copy. Every page handles
its URL and the backend the same way:

- **URL parameters.** A route declares a Joi schema in `options.validate`, built with `pageQuery()` from
  `src/server/common/helpers/validation/page-parameters.js`. That is all it does: a missing or malformed query or path
  parameter is "Page not found" on every page, set once in `server.js`. A check that needs the backend, such as
  "can this user report for this period now", is a route `pre` step (`requireOpenDataPeriod`), so the handler has no
  checks of its own.
- **Calling the backend.** Add a method to `src/server/services/backend-api.service.js` that returns what the page
  needs. An expected "no" is a value (an empty list, or `null`), so a page never looks at a status code.
- **An id in the address the backend doesn't have.** Anyone can type an id, so this is an expected "no": the service
  method returns `null` and the page shows "Page not found". A submission that is another organisation's is shown the
  same way, so a page can't be used to find out which ids exist. For a packaging submission, wrap the call in
  `submissionOrNotFound()` (`src/server/routes/report-packaging-data/data-period.js`).
- **When the backend fails.** Don't catch it in a handler. The `ApiError` reaches `catchAll`
  (`src/server/common/helpers/errors.js`), which logs it once and shows the page: 503 when the backend can't be
  reached, times out or answers 5xx, and 500 for anything that is ours to fix (a refused API key, a rejected request,
  a response we can't read). `ApiError.errorCode` is the backend's own code, for telling its answers apart.
- **Text.** What the user reads comes from `src/server/locales/`, looked up by a code, so it can be shown in Welsh.
  Use the backend's codes, dates and flags, and never show its text. See [Welsh / English](#welsh--english).

### Welsh / English

The service can be shown in English or Welsh in the same way as the regulators' service
([waste-packaging-regulators-fe](https://github.com/DEFRA/waste-packaging-regulators-fe)) and
[waste-obligations-frontend](https://github.com/DEFRA/waste-obligations-frontend), so a user moving between the CDP
services keeps their language.

- **Choosing the language.** `getLocale(request)` (`src/server/common/helpers/i18n/get-locale.js`) takes the `lang`
  query parameter (`?lang=cy`; the last supported one if it's given more than once). Without one: when B2C sends the
  user back from sign-in, the language kept for the round trip (`authLocale` in the session); otherwise
  `getLocaleWithoutLang`, the browser's preferred supported language from `Accept-Language`, by weight (`q`), skipping
  any it marks `q=0`, then English. Anything else in `lang` is ignored, not an error.
- **Keeping it.** The language is carried in the address, not the session: while the page is in Welsh, every link and
  redirect to this service adds `lang=cy`, so a Welsh page can be bookmarked or shared. (Not the demo pages under
  `routes/demo`, which are design examples.) English adds nothing, unless
  the next page would otherwise be Welsh (`getLocaleWithoutLang` gives Welsh for the browser): then it adds `lang=en`,
  so English chosen with the toggle stays.
  - In controllers, use `localeUrlFor(request, href)` for a link and `redirectWithLocale(h, request, path)` for a
    redirect, from `src/server/common/helpers/i18n/locale-url.js`. Give `redirectWithLocale` the service's own path:
    `plugins/forwarded-prefix-redirects.js` adds the prefix to every redirect. The layout's links (`serviceUrl`,
    `cookiesHref`, the navigation and breadcrumb Home) come from the context already in the page's language.
  - Anything that sends the browser back to us, such as the CDP uploader's `redirect`, needs `lang` too.
  - Signing in: `plugins/require-auth.js` keeps the language (`persistAuthLocale`), because B2C returns to
    `/signin-oidc` with no `lang`. Only that return reads it, so a sign-in left unfinished changes no other page.
    Sign-in returns the user to their page in that language, and starts a new session, which clears it.
  - Signing out: B2C sends the user back to a fixed address with no `lang`, as in the regulators' service, so the
    page after sign-out is in the browser's language. (An address B2C hasn't registered can be refused.)
- **The toggle.** The GOV.UK Design System
  [language navigation](https://design-system.service.gov.uk/components/language-navigation/) component, in the
  service navigation on every page (`layouts/main.njk`, items from `language-navigation.js`). Each language is named
  in its own language. The regulators' and obligations services put the same links in their own components.
- **Text.** Every word a page shows is in `src/server/locales/en.json` and `cy.json`, under the same key. Controllers
  use `translate(locale, 'a.full.key')` from `src/server/common/helpers/i18n/translate.js`; templates use
  `t(locale, "a.full.key")`. Write the whole key, so lint can check it and a search finds where it's used. The layout's
  text (header, footer, cookie banner, phase banner) is under `common`. Where the Welsh hasn't come yet, `cy.json` has
  the English with ` (welsh)` on the end: see [src/server/locales/README.md](src/server/locales/README.md).
- **Marking the language.** `page.njk` sets `<html lang>` from `locale`, and all of a page's text is in it.
- **Trying it.** Select Cymraeg in the service navigation, or add `?lang=cy` to any address.

#### Adding text

`npm run lint` (and so every pull request) fails when a page's text isn't in the locale files:

| Check                 | Tool                                                                                                                    | Fails on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lint:js`             | [eslint-plugin-i18next](https://github.com/edvardchen/eslint-plugin-i18next) `no-literal-string`, in `eslint.config.js` | Text written in a controller or helper that builds a page, for example `pageTitle: 'About'`, even one lower-case word in a text property (`heading: 'submitted'`), or text of more than one word in an UPPER_CASE constant (one word there could be a backend code, such as `'Large'`, so it isn't checked)                                                                                                                                                                                                                                                                                       |
| `lint:js`             | [eslint-plugin-i18n-json](https://github.com/godaddy/eslint-plugin-i18n-json) `identical-keys`                          | A key in `en.json` that isn't in `cy.json`, or the other way round                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lint:i18n-keys`      | [i18n-unused](https://github.com/mxmvshnvsk/i18n-unused) `display-missed`, in `i18n-unused.config.cjs`                  | A `translate(locale, '…')`, `hasTranslation('…')` or template `t(locale, "…")` whose key isn't in the locale files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `lint:i18n-templates` | `scripts/lint-i18n-templates.js` (no published tool checks Nunjucks)                                                    | Text in a template's markup (including `alt`, `title`, `aria-label` and a button's `value`); static text given to a component (`text: "…"`, `html: "…"`, `attributes: { "aria-label": "…" }`), output (`{{ "…" }}`, `{{ x or "…" }}`), set (`{% set heading = "…" %}`), in a list (`["…"]`) or given by position (`myMacro("…")`, `x \| replace("a", "…")`); a GOV.UK component called without the param that replaces its built-in English, such as `govukBreadcrumbs` without `labelText`, `govukFooter` without `copyright`, or a form component's `errorMessage` without `visuallyHiddenText` |

To fix one, add the key to `en.json` with the English and to `cy.json` with the Welsh, or the English and ` (welsh)`,
then use the key. A key built at run time, such as one from a period id, can't be checked by lint: check it in a test
(`data-collection-periods.test.js` does) or with `hasTranslation()`. The demo pages (`routes/demo`) aren't checked.

## Uploading a packaging file

The upload page's form posts the file straight to the
[CDP uploader](https://portal.cdp-int.defra.cloud/documentation/how-to/file-upload.md), never to this service. The
uploader scans the file and puts a clean one in an S3 bucket.

1. **Showing the upload page starts the upload.** The backend is told (`POST /packaging/submissions/file-uploads`),
   which creates the packaging submission and gives the URL the uploader reports to. The uploader is then asked for
   somewhere to post the file (`POST /initiate`).
2. **The uploader sends the browser to the "checking" page**, which tells the backend which file was sent
   (`POST /packaging/submissions/{id}/file-sent` with the upload's `fileId`), is told what the user does next, and
   goes where it says. While the answer is to wait, the page reloads itself with a meta refresh, not JavaScript, and
   asks the same way again. The file is named so that an old "checking" page opened again can't mark an upload
   started since as sent.

   The page's address names what it is about: `?submission=`, `?file=` and `?upload=`. "Check your upload" is the
   same, with `?submission=` alone. The backend checks the user acts for the submission's organisation, whatever
   the address says, and says which period the submission is for.

3. **A rejected file sends the user back to the upload page** with our own text for the uploader's error code
   (`reportPackagingData.upload.errors` in the locale files). The uploader's text is never shown.
4. **A form sent with no file is found by asking the uploader**, which tells the backend nothing in that case.
   Asking needs the uploader's `uploadId`, which only the session that showed the form has.
5. **Each showing of the upload page has its own reference** (`?upload=` on the "checking" page's address, and
   `metadata.uploadReference` to the uploader, which sends it on to the backend with the file's result). Two uploads
   can be under way for one submission, in two tabs or by two users of an organisation, and the backend keeps the
   first to finish. A "checking" page whose reference is not the one the backend kept sends the user back to the
   upload page, told the file could not be uploaded. The session remembers each upload it started by its
   reference, but only for what an address can't carry: the uploader's `uploadId`, and whether this session sent
   the file.
6. **A user whose session ended before they sent the form chooses their file again.** The uploader takes the form
   whether or not the user is still signed in, and sends the browser to the "checking" page, which sends it to sign
   in. The session they come back in knows nothing of the upload, so the page can't ask the uploader whether the form
   held a file, and doesn't tell the backend one was sent. It asks the backend what it has:
   - If that upload's file is the submission's latest file (it was recorded as sent before the session ended, or the
     uploader has already reported it), the page carries on.
   - Otherwise the user goes straight back to the upload page, told to select a file. The upload page then starts the
     next upload with `abandonedFileId`, so the backend ignores anything the uploader still reports for the old one.
7. **One upload at a time.** From when the backend is told a file was sent until its result comes, the backend
   starts no other upload for the submission (409 `packaging.upload_in_progress`). The upload page then has no form
   to show and sends the user to the "checking" page, in any tab and for any user of the organisation. Unless this
   session sent that file, the page has no `?file=` or `?upload=`: it only reads the submission, and when the wait is over it
   goes back to the upload page with no message, because the result of someone else's file isn't this user's.
8. **The backend keeps the time limit, not this service.** If the uploader hasn't reported a file's result 4 minutes
   after it was sent (the backend's `Packaging:UploadTimeoutSeconds`), the backend marks the file `Failed` and
   ignores a result that comes later. The "checking" page then sends the user back to the upload page, told the
   file could not be uploaded.

| Setting                                            | What                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `CDP_UPLOADER_URL`                                 | The uploader. Per environment in CDP; `http://localhost:7337` locally                                         |
| `CDP_UPLOADER_S3_BUCKET`                           | The bucket's full name, with the environment's prefix and suffix. The uploader must be enabled for it in CDP  |
| `WASTE_SUBMIT_REG_PACKAGING_API_CALLBACK_BASE_URL` | Only locally: the backend's URL as the uploader sees it from Docker. Elsewhere the backend's base URL is used |

The backend client needs the `write` scope as well as `read`, to start an upload.

In CDP the uploader gives a path on this service's own host (`/upload-and-scan/...`), which the platform routes to it.
Locally it is on another port, so the content security policy lets a form post there outside production.

The policy's `form-action` also names Azure AD B2C. If the session has ended by the time the user selects Upload, the
uploader still takes the file and sends the browser back here, and this service sends it on to sign in. Chrome
applies `form-action` to every redirect that follows a form, so it would block that sign-in otherwise.

### Running the upload locally

```bash
docker compose up -d floci redis cdp-uploader   # the uploader, with its buckets and queues
```

Add this to `.env`, so the uploader, which is in Docker, can reach the backend on your machine:

```bash
WASTE_SUBMIT_REG_PACKAGING_API_CALLBACK_BASE_URL=http://host.docker.internal:8085
```

Then run the backend and `npm run dev` as above. The uploader's mock scanner takes three seconds, and rejects any file
with "virus" in its name.

## Local Development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

Install git hooks (optional)

```bash
npm run git:hooks
```

### Development

To run the application in `development` mode run:

```bash
npm run dev
```

### Production

To mimic the application running in `production` mode locally run:

```bash
npm start
```

### Npm scripts

All available Npm scripts can be seen in [package.json](./package.json)
To view them in your command line run:

```bash
npm run
```

### AI code review

`npm run review` asks an AI agent to review your branch against `main` (plus any
uncommitted work), following the skill in
[.agents/skills/pr-review](./.agents/skills/pr-review/SKILL.md). It also fetches
the branch's Jira story and checks the change against its acceptance criteria.

```bash
npm run review                         # this branch vs origin/main + uncommitted work
npm run review -- origin/main...HEAD   # a specific git range
JIRA_ISSUE=SUB-476 npm run review      # use a different Jira ticket
```

On Windows, run it from Git Bash or WSL: the script needs `sh`, which cmd and
PowerShell don't have.

It exits `0` with no Blocking findings, `1` with Blocking findings and `2` if the
review did not run. You can also ask an agent directly, e.g. `/pr-review` in
Claude Code.

#### Choosing the agent

By default the first of `claude`, `codex` or `gemini` on your `PATH` is used. To
pick one, or use another agent CLI:

| Variable          | Example                    | Purpose                                           |
| ----------------- | -------------------------- | ------------------------------------------------- |
| `PR_REVIEW_AGENT` | `codex`                    | `claude`, `codex` or `gemini`                     |
| `PR_REVIEW_CMD`   | `my-agent run --read-only` | Any command; the prompt is passed as its last arg |

#### Jira

The Jira ticket is taken from the branch name, e.g. `SUB-476-sonarcloud`
→ `SUB-476` (falling back to the commit messages). The story is read from the
ticket's description. If the variables below are not set, or Jira cannot be
reached, the review runs without the story.

| Variable            | Required | Purpose                                                                            |
| ------------------- | -------- | ---------------------------------------------------------------------------------- |
| `JIRA_BASE_URL`     | Yes      | `https://api.atlassian.com/ex/jira/<cloudId>` — see below                          |
| `JIRA_API_TOKEN`    | Yes      | Your [Jira API token](https://id.atlassian.com/manage-profile/security/api-tokens) |
| `JIRA_EMAIL`        | Cloud    | Your Jira account email (leave unset for a Data Center personal access token)      |
| `JIRA_EXTRA_FIELDS` | No       | Extra fields to include, e.g. `customfield_10100`                                  |
| `JIRA_PROJECT`      | No       | Ticket prefix to look for in the branch name (default `SUB`)                       |

##### Creating the API token

The review only reads tickets, so give the token read access and nothing else:

1. Go to [Atlassian API tokens](https://id.atlassian.com/manage-profile/security/api-tokens)
   and choose **Create API token with scopes**.
2. Name it (e.g. `pr-review`) and pick an expiry.
3. Choose the **Jira** app.
4. Select the single scope **`read:jira-work`** (read issues and their fields).
   Do not add any `write:` or `manage:` scopes.
5. Create the token and copy it — it is only shown once.

A scoped token only works through Atlassian's API gateway, not your site's own
URL (that returns `401`). Find your site's cloud ID:

```bash
curl -s https://<site>.atlassian.net/_edge/tenant_info
# {"cloudId":"abcd1234-..."}
```

and use `https://api.atlassian.com/ex/jira/<cloudId>` as `JIRA_BASE_URL`.

> A token made with plain **Create API token** (no scopes) works against
> `https://<site>.atlassian.net` directly, but has your account's full access,
> including write — prefer the scoped token.

##### Setting the variables

Set them in your shell profile (e.g. `~/.zshrc`), never in a committed file. On
macOS you can keep the token in the Keychain rather than in plain text:

```bash
security add-generic-password -a "$USER" -s jira-api-token -w '<your token>'
```

```bash
# ~/.zshrc
export JIRA_BASE_URL=https://api.atlassian.com/ex/jira/<cloudId>
export JIRA_EMAIL=you@example.com
export JIRA_API_TOKEN=$(security find-generic-password -s jira-api-token -w)
```

Open a new terminal, then check the connection:

```bash
sh scripts/pr-review-jira.sh SUB-476
```

#### Troubleshooting

- Getting OAuth errors after the Jira integration runs: ensure your terminal is logged in to your LLM

### Update dependencies

To update dependencies use [npm-check-updates](https://github.com/raineorshine/npm-check-updates):

> The following script is a good start. Check out all the options on
> the [npm-check-updates](https://github.com/raineorshine/npm-check-updates)

```bash
ncu --interactive --format group
```

### Formatting

#### Windows prettier issue

If you are having issues with formatting of line breaks on Windows update your global git config by running:

```bash
git config --global core.autocrlf false
```

## Docker

### Development image

> [!TIP]
> For Apple Silicon users, you may need to add `--platform linux/amd64` to the `docker run` command to ensure
> compatibility fEx: `docker build --platform=linux/arm64 --no-cache --tag waste-submit-reg-packaging-fe`

Build:

```bash
docker build --target development --no-cache --tag waste-submit-reg-packaging-fe:development .
```

Run:

```bash
docker run -p 3000:3000 waste-submit-reg-packaging-fe:development
```

### Production image

Build:

```bash
docker build --no-cache --tag waste-submit-reg-packaging-fe .
```

Run:

```bash
docker run -p 3000:3000 waste-submit-reg-packaging-fe
```

### Docker Compose

A local environment with:

- Floci (replacing Localstack) for AWS services (S3, SQS)
- Redis
- MongoDB
- This service.
- A commented out backend example.

```bash
docker compose up --build -d
```

### Dependabot

We have added an example dependabot configuration file to the repository. You can enable it by renaming
the [.github/example.dependabot.yml](.github/example.dependabot.yml) to `.github/dependabot.yml`

### SonarCloud

Instructions for setting up SonarCloud can be found in [sonar-project.properties](./sonar-project.properties).

## Test Suite

A test suite for this application exists within this repo:

[waste-submit-journey-tests](https://github.com/DEFRA/waste-submit-journey-tests)

It contains tests for:

- functional
- accessibility
- security
- cross-browser
- api tests

It can be run within CDP against an environment from here:

[CDP Test Suite](https://portal.cdp-int.defra.cloud/test-suites/waste-submit-journey-tests)

See the repo for various profiles that can be run to run different types of tests.

### ZAP active scan of a branch

Every pull request runs the journey tests through OWASP ZAP's passive scan. To run ZAP's active scan, which sends
attack requests to every page the journeys reach, signed in, start **ZAP Active Scan** from the Actions tab on your
branch ([security-scan.yml](.github/workflows/security-scan.yml)). It builds the branch's image and runs the journey
tests' `security` profile against it on the runner, with the B2C stub, so nothing reaches a CDP environment or the B2C
test tenant. It takes up to about an hour, and fails on any High or Medium alert the team hasn't accepted. The report
is the `zap-report-security` artifact of the run. Main is scanned on weekday nights from waste-submit-journey-tests. See its
README, Active scan.

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable
information providers in the public sector to license the use and re-use of their information under a common open
licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.
