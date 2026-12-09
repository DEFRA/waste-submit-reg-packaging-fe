# waste-submit-reg-packaging-fe

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_waste-submit-reg-packaging-fe&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_waste-submit-reg-packaging-fe)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_waste-submit-reg-packaging-fe&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_waste-submit-reg-packaging-fe)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_waste-submit-reg-packaging-fe&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_waste-submit-reg-packaging-fe)

Core delivery platform Node.js Frontend Template.

- [Requirements](#requirements)
  - [Node.js](#nodejs)
- [Server-side Caching](#server-side-caching)
- [Redis](#redis)
- [Local Development](#local-development)
  - [Setup](#setup)
  - [Development](#development)
  - [Production](#production)
  - [Npm scripts](#npm-scripts)
  - [Update dependencies](#update-dependencies)
  - [Formatting](#formatting)
    - [Windows prettier issue](#windows-prettier-issue)
- [Docker](#docker)
  - [Development image](#development-image)
  - [Production image](#production-image)
  - [Docker Compose](#docker-compose)
  - [Dependabot](#dependabot)
  - [SonarCloud](#sonarcloud)
- [Test Suite] (#test-suite)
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
the seeded users: pick any of them. Set `B2CMOCK_AUTO_SELECT_USER_ID` in epr-local-environment's `.env` to skip the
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
- **When the backend fails.** Don't catch it in a handler. The `ApiError` reaches `catchAll`
  (`src/server/common/helpers/errors.js`), which logs it once and shows the page: 503 when the backend can't be
  reached, times out or answers 5xx, and 500 for anything that is ours to fix (a refused API key, a rejected request,
  a response we can't read). `ApiError.errorCode` is the backend's own code, for telling its answers apart.
- **Text.** What the user reads comes from `src/server/locales/`, looked up by a code, so it can be shown in Welsh.
  Use the backend's codes, dates and flags, and never show its text.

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

## Release flight check

List the Jira tickets in the **Ready to Deploy** column before a release, with the pull requests linked to
each one. A **PR status** column says whether all, some or none of a ticket's pull requests are merged, and on
the page you can click a ticket to see its pull requests. Pull requests closed without merging are left out.
It only reads from Jira and never changes a ticket.

Each of those tickets also shows a **Ticket status**: `Incomplete` when its **Release Impact**
or **Test Exit Summary** field is not set.

It also lists the tickets in the board's **Testing** column and highlights any whose branches are already
merged into `main`, because that work would go out with a release before its testing has finished. A branch
counts as merged when its pull request into `main` is merged.

From all of that, each Ready to Deploy ticket gets a **Release status**:

| Release status | Meaning                                                                                                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ready          | Every pull request is merged, the ticket status is OK, and none of its commits in `main` is ahead of a commit for a ticket that is not ready                                |
| Warning        | Every pull request is merged and the ticket status is OK, but some of its commits are ahead of a commit for a ticket that is not ready: releasing it releases that work too |
| Not ready      | A pull request is not merged, or the ticket status is not OK                                                                                                                |

Finally it suggests what the next fix version should include, in three groups. **Ready** and **Warning** hold
the Ready to Deploy tickets with those release statuses; each ticket with a warning names the work it was
merged after. **Needs attention** holds the Ready to Deploy tickets that are not ready and any ticket still in
Testing whose work is already in `main`, each with what is left to do. Below that, a warning names any fix version that already exists in the project and is
not released yet, with the listed tickets it holds, so you can check it before making another.

A ticket's components are in the terminal table and, on the page, in the section that opens when you click the
ticket, each as a pill.

On the page the PR status, the ticket status and the release status are icons. Hover over one for the status
in words and the reason; the ticket status and release status are also written out in the section that opens
under the ticket. The terminal table keeps the words.

| Icon               | PR status        | Ticket status | Release status |
| ------------------ | ---------------- | ------------- | -------------- |
| Green tick         | All merged       | OK            | Ready          |
| Amber half circle  | Some merged      |               |                |
| Amber triangle     |                  | Incomplete    | Warning        |
| Red cross          | None merged      |               | Not ready      |
| Grey circled dash  | No pull requests |               |                |
| Grey question mark | Not available    | Not available |                |

The PR status keeps its count beside the icon, for example `1 of 2`. In the section that opens under a ticket,
each required field has a green tick when it is set, a red cross when it is not, and a grey question mark when
it could not be read.

The release status has the same icon wherever it appears: on the card at the top, and beside each commit in
the **Merged into main** graph, where a commit for a ticket that is not ready also says why in words.

The **Branches** column of the tickets still in Testing uses the PR status icons for how many of a ticket's
branches are in `main`: a tick for all of them, a half circle for some, a cross for none. The icon states the
fact only. For a ticket in Testing, work in `main` is the thing to look at, and it is the red highlight on the
row that says so, not the colour of the icon.

### Running it from Claude Code

The check is also a Claude Code skill, in `skills/release-flight-check/SKILL.md`. Install it once:

```bash
npm run release-check:install-skill
```

That copies the skill to `~/.claude/skills/release-flight-check`. Start a new Claude Code session, then type
`/release-flight-check` or ask Claude to check the release. The installed copy runs the scripts in this repo,
so it works from any folder, but the repo must stay checked out. Run the install again after moving the repo or
after `SKILL.md` changes.

| Option          | What it does                                                            |
| --------------- | ----------------------------------------------------------------------- |
| `--name <name>` | Install under another name, which is also the `/` command               |
| `--force`       | Replace a skill of the same name that was not installed from this repo  |
| `--uninstall`   | Remove the installed skill (add `--name` if it was installed under one) |

If a different skill already has that name, the install stops without changing anything and tells you to pick
one of the first two options.

### What is already in main

The check also reads, from GitHub, the history of the `main` branch of every repository those pull requests
belong to, and shows it as a graph under **Merged into main**: one row per commit, newest first, with when it
was merged, its tag, its pull request and the tickets it belongs to. This is there to catch work that is in
`main` for a ticket that is not ready, because a release of `main` sends it out with everything merged after
it.

A commit belongs to a ticket when it merged a pull request linked to the ticket in Jira, or when its message
names the ticket. Each one is marked with where its ticket stands:

| Mark  | Meaning                                                                                                              |
| ----- | -------------------------------------------------------------------------------------------------------------------- |
| Green | Ready                                                                                                                |
| Amber | Warning: would be ready, but merged after work that is not ready, in this repository or another                      |
| Red   | Not ready: a pull request not merged or a field not set, still being tested, or in any other status that is not done |
| Grey  | A ticket that is done, or no ticket                                                                                  |

Work is treated as **not ready** when its ticket is red. From the oldest such commit upwards the line of the
graph is red: releasing `main` anywhere on the red releases that work. Each repository says where that work
starts and names the last commit, and tag, before it. Three warnings come from this:

- a ticket with a **Warning**: it would be ready, but was merged after work that is not ready, so releasing it
  releases that work too;
- a ticket that is **neither waiting to be released nor being tested, and is not done**, but is named by a commit in `main` (for example one still
  In Progress). It is also added to **Needs attention**;
- a ticket's pull request that was **merged into a branch other than `main`**, so is not in `main` at all.

None of these blocks anything: they are there for you to decide on, case by case. On the page, a ticket's pull
requests also show when each was merged.

On the page each repository is a card you can open and close by clicking its heading. A card starts open when
its `main` has work that is not ready, and closed otherwise. The edge of the card is red when it has such
work, amber when it has none but a pull request went into another branch, and green when there is nothing to
report; the colour shows whether the card is open or closed.

Public repositories are read without a token, up to GitHub's limit of 60 requests an hour (a run makes about
two per repository). Set `GITHUB_TOKEN` to read private repositories, such as `cdp-app-config`, and to lift
that limit. A repository that cannot be read says so on its card and the rest of the check carries on.

The pull requests are the ones in the ticket's Development panel in Jira. A pull request is linked there
automatically when the ticket key (for example `SUB-123`) is in its title, branch name or a commit message.

```bash
npm run release-check                 # list the tickets and open them as an HTML page
npm run release-check -- --no-open    # list the tickets in the terminal only
```

The page is written to `.cache/release-flight-check.html` (not committed) and opened in your default browser.
To change how it looks, edit the template `scripts/release-flight-check-report.html`.

It uses the same Jira settings as `scripts/pr-review-jira.sh`. Set them, and the GitHub ones, as environment
variables or as `JIRA_*`, `GIT_*` and `GITHUB_*` lines in your `.env` file (an environment variable wins over
`.env`):

| Variable               | Required | Description                                                                               |
| ---------------------- | -------- | ----------------------------------------------------------------------------------------- |
| `JIRA_BASE_URL`        | Yes      | `https://api.atlassian.com/ex/jira/<cloudId>` for a scoped token, or your site URL        |
| `JIRA_API_TOKEN`       | Yes      | Your [Jira API token](https://id.atlassian.com/manage-profile/security/api-tokens)        |
| `JIRA_EMAIL`           | Cloud    | Your Jira account email (leave unset for a Data Center personal access token)             |
| `JIRA_PROJECT`         | No       | Project key to search (default `SUB`)                                                     |
| `JIRA_RELEASE_STATUS`  | No       | Status to list (default `Ready to Deploy`)                                                |
| `JIRA_JQL`             | No       | Your own JQL, used instead of the project and status                                      |
| `JIRA_TESTING_STATUS`  | No       | Status behind the Testing column (default `In Review`)                                    |
| `JIRA_REQUIRED_FIELDS` | No       | Fields a ticket must have set, by name or id (default `Release Impact,Test Exit Summary`) |
| `JIRA_SITE_URL`        | No       | Address you browse Jira at, for the page's ticket links (default: asked from Jira)        |

| Variable            | Required | Description                                                                                    |
| ------------------- | -------- | ---------------------------------------------------------------------------------------------- |
| `GITHUB_TOKEN`      | No       | [GitHub token](https://github.com/settings/tokens) for private repositories and a higher limit |
| `GITHUB_API_URL`    | No       | GitHub API address (default `https://api.github.com`)                                          |
| `GIT_MAIN_BRANCH`   | No       | Branch releases are made from (default `main`; `master` is tried when a repository lacks it)   |
| `GIT_HISTORY_LIMIT` | No       | Commits to read from each repository's main branch (default `100`, at most `500`)              |
| `GIT_HISTORY`       | No       | Set to `off` to skip reading GitHub                                                            |

A fine-grained GitHub token needs read access to **Contents** and **Pull requests** on the repositories; a
classic token needs the `repo` scope for private ones. The token is only ever sent to the GitHub API address.

A scoped Jira token needs only the `read:jira-work` scope. To fetch a single ticket: `sh scripts/pr-review-jira.sh SUB-123`.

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
