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
for `npm run dev`. The host comes from the request's `Host` header.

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
