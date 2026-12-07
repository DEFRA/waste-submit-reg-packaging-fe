#!/usr/bin/env sh
# Lists the Jira tickets waiting to be released (the 'Ready to Deploy' column)
# and the pull requests linked to each, in the terminal and as an HTML page
# opened in your browser. It also lists the tickets still being tested (the
# 'Testing' column) and flags any whose branches are already merged into main,
# because that work would go out with a release before its testing has
# finished. It only reads from Jira (GET requests); it never changes a ticket.
#
#   npm run release-check                 list the tickets and open the page
#   npm run release-check -- --no-open    list the tickets in the terminal only
#
# The page is written to .cache/release-flight-check.html.
#
# Settings (the same ones scripts/pr-review-jira.sh uses). Set them as
# environment variables or as JIRA_* lines in the repo's .env file; an
# environment variable wins over .env.
#   JIRA_BASE_URL        https://api.atlassian.com/ex/jira/<cloudId> for a scoped
#                        read:jira-work token, or your Jira site URL
#   JIRA_API_TOKEN       your Jira API token (or a Data Center personal access token)
#   JIRA_EMAIL           your Jira Cloud account email; leave unset for a Data Center PAT
#   JIRA_PROJECT         optional project key (default SUB)
#   JIRA_RELEASE_STATUS  optional status to list (default "Ready to Deploy")
#   JIRA_JQL             optional JQL to use instead of the project and status above
#   JIRA_TESTING_STATUS  optional status of the tickets still being tested (default
#                        "In Review", the status behind the board's Testing column)
#   JIRA_SITE_URL        optional address you browse Jira at, for the page's ticket
#                        links, e.g. https://<your-site>.atlassian.net (default: asked
#                        from Jira)
#
# Exit codes: 0 printed the lists (even if empty, and even if tickets are
# flagged), 1 missing settings or an unknown option, 2 request failed.

open_page=yes
for arg in "$@"; do
  case "$arg" in
    --no-open) open_page=no ;;
    *)
      echo "release-flight-check: unknown option $arg" >&2
      exit 1
      ;;
  esac
done

# Pick up JIRA_* lines from .env. Only those lines are read and nothing in the
# file is executed, so the app's other settings stay out of this script.
env_file="$(dirname "$0")/../.env"
if [ -f "$env_file" ]; then
  carriage_return=$(printf '\r')
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%"$carriage_return"}
    line=${line#export }
    case "$line" in
      JIRA_*=*) ;;
      *) continue ;;
    esac
    name=${line%%=*}
    value=${line#*=}
    case "$name" in
      *[!A-Z0-9_]*) continue ;;
    esac
    case "$value" in
      \"*\") value=${value#\"} value=${value%\"} ;;
      \'*\') value=${value#\'} value=${value%\'} ;;
    esac
    eval "[ -n \"\${$name:-}\" ]" || export "$name=$value"
  done <"$env_file"
fi

base_url=${JIRA_BASE_URL%/}
email=$JIRA_EMAIL
project=${JIRA_PROJECT:-SUB}
status=${JIRA_RELEASE_STATUS:-Ready to Deploy}
testing_status=${JIRA_TESTING_STATUS:-In Review}
if [ -n "$JIRA_JQL" ]; then
  jql=$JIRA_JQL
  heading="JQL: $jql"
else
  jql="project = \"$project\" AND status = \"$status\" ORDER BY key ASC"
  heading="'$status' (project $project)"
fi
testing_jql="project = \"$project\" AND status = \"$testing_status\" ORDER BY key ASC"
testing_heading="'$testing_status' (project $project)"

if [ -z "$base_url" ] || [ -z "$JIRA_API_TOKEN" ]; then
  echo "release-flight-check: needs JIRA_BASE_URL and JIRA_API_TOKEN, in the environment or .env (see scripts/release-flight-check.sh)" >&2
  exit 1
fi

fields="summary,status,issuetype,assignee,fixVersions"

# Jira Cloud pages with nextPageToken on /rest/api/3/search/jql; Data Center
# still uses startAt on /rest/api/2/search.
case "$base_url" in
  *atlassian.*) url="$base_url/rest/api/3/search/jql" ;;
  *) url="$base_url/rest/api/2/search" ;;
esac

# Credentials go to curl on stdin so the token never appears in `ps` output.
if [ -n "$email" ]; then
  auth="user = \"$email:$JIRA_API_TOKEN\""
else
  auth="header = \"Authorization: Bearer $JIRA_API_TOKEN\""
fi

# Reads one page of search results; prints the cursor for the next page (empty
# when this is the last) and then one JSON line per ticket.
read_page='
let input = ""
for await (const chunk of process.stdin) input += chunk
const page = JSON.parse(input)
const issues = page.issues ?? []
let next = ""
if ("nextPageToken" in page || "isLast" in page) {
  next = page.isLast || !page.nextPageToken ? "" : page.nextPageToken
} else if (typeof page.total === "number") {
  const seen = (page.startAt ?? 0) + issues.length
  next = issues.length && seen < page.total ? String(seen) : ""
}
const flat = (value) => String(value ?? "").replace(/\s+/g, " ").trim()
const lines = [next]
for (const { id, key, fields = {} } of issues) {
  lines.push(JSON.stringify({
    id: flat(id),
    key,
    type: flat(fields.issuetype?.name),
    status: flat(fields.status?.name),
    assignee: flat(fields.assignee?.displayName) || "Unassigned",
    fixVersions: (fields.fixVersions ?? []).map((v) => flat(v.name)).join(", ") || "-",
    summary: flat(fields.summary)
  }))
}
process.stdout.write(lines.join("\n") + "\n")
'

# search_tickets <jql>: puts one JSON line per matching ticket in $tickets.
search_tickets() {
  tickets=""
  cursor=""
  while :; do
    case "$url" in
      */search/jql) page_param=${cursor:+nextPageToken=$cursor} ;;
      *) page_param=startAt=${cursor:-0} ;;
    esac

    response=$(printf '%s\n' "$auth" |
      curl --silent --show-error --fail --max-time 20 --get \
        --header 'Accept: application/json' --config - \
        --data-urlencode "jql=$1" \
        --data-urlencode "fields=$fields" \
        --data-urlencode "maxResults=100" \
        ${page_param:+--data-urlencode "$page_param"} \
        "$url") || {
      echo "release-flight-check: Jira search failed for: $1" >&2
      exit 2
    }

    page=$(printf '%s' "$response" | node --input-type=module -e "$read_page") || {
      echo "release-flight-check: could not read the Jira response" >&2
      exit 2
    }

    cursor=$(printf '%s\n' "$page" | head -n 1)
    rows=$(printf '%s\n' "$page" | tail -n +2)
    if [ -n "$rows" ]; then
      tickets="${tickets:+$tickets
}$rows"
    fi
    [ -z "$cursor" ] && break
  done
}

# The pull requests and branches linked to each ticket, as shown in the
# Development panel on the ticket in Jira (they get there through the GitHub
# for Jira app, when the ticket key is in a branch name, commit message or pull
# request title). Jira has no documented API for this, so a failure here is not
# fatal: the ticket is listed with its development work marked as not available.
jira_get() {
  printf '%s\n' "$auth" |
    curl --silent --fail --max-time 20 \
      --header 'Accept: application/json' --config - "$1" 2>/dev/null
}

# Prints the names of the tools (e.g. GitHub) holding a ticket's pull requests
# or branches. Takes the kind of data: pullrequest or branch.
read_sources='
let input = ""
for await (const chunk of process.stdin) input += chunk
const { summary } = JSON.parse(input)
if (!summary) process.exit(1)
const sources = Object.keys(summary[process.argv[1]]?.byInstanceType ?? {})
for (const source of sources) if (/^[\w.-]+$/.test(source)) console.log(source)
'

# Prints one JSON line per pull request or branch linked to the ticket. Takes
# the ticket id and the kind of data: pullrequest or branch. Pull requests
# closed without merging (Jira calls them DECLINED) are left out: they are not
# part of the release.
read_development='
let input = ""
for await (const chunk of process.stdin) input += chunk
const { detail } = JSON.parse(input)
if (!Array.isArray(detail)) process.exit(1)
const [ticketId, dataType] = process.argv.slice(1)
const flat = (value) => String(value ?? "").replace(/\s+/g, " ").trim()
for (const { pullRequests = [], branches = [] } of detail) {
  for (const pr of dataType === "pullrequest" ? pullRequests : []) {
    if (["DECLINED", "CLOSED"].includes(flat(pr.status).toUpperCase())) continue
    console.log(JSON.stringify({
      ticketId,
      number: flat(pr.id),
      title: flat(pr.name),
      status: flat(pr.status),
      url: flat(pr.url),
      repo: flat(pr.repositoryName),
      branch: flat(pr.source?.branch),
      target: flat(pr.destination?.branch)
    }))
  }
  for (const branch of dataType === "branch" ? branches : []) {
    console.log(JSON.stringify({
      ticketId,
      branchOnly: true,
      url: flat(branch.url),
      repo: flat(branch.repository?.name),
      branch: flat(branch.name)
    }))
  }
}
'

# lookup_development <tickets> <kinds>: puts one JSON line per pull request or
# branch linked to the tickets in $development. Kinds is "pullrequest" or
# "pullrequest branch".
lookup_development() {
  development=""
  dev_status="$base_url/rest/dev-status/latest/issue"
  for id in $(printf '%s\n' "$1" | sed -n 's/^{"id":"\([0-9][0-9]*\)".*/\1/p'); do
    found=""
    if summary=$(jira_get "$dev_status/summary?issueId=$id"); then
      for kind in $2; do
        sources=$(printf '%s' "$summary" | node --input-type=module -e "$read_sources" "$kind") || {
          found="{\"ticketId\":\"$id\",\"unknown\":true}"
          break
        }
        for source in $sources; do
          if detail=$(jira_get "$dev_status/detail?issueId=$id&applicationType=$source&dataType=$kind") &&
            rows=$(printf '%s' "$detail" | node --input-type=module -e "$read_development" "$id" "$kind"); then
            if [ -n "$rows" ]; then
              found="${found:+$found
}$rows"
            fi
          else
            found="{\"ticketId\":\"$id\",\"unknown\":true}"
            break 2
          fi
        done
      done
    else
      found="{\"ticketId\":\"$id\",\"unknown\":true}"
    fi
    if [ -n "$found" ]; then
      development="${development:+$development
}$found"
    fi
  done
}

# 1. The tickets waiting to be released, with their pull requests.
search_tickets "$jql"
release_tickets=$tickets
if [ -n "$release_tickets" ]; then
  echo "release-flight-check: looking up the pull requests linked to each ticket in $heading ..." >&2
fi
lookup_development "$release_tickets" "pullrequest"
release_development=$development

# 2. The tickets still being tested, with their pull requests and branches, to
#    spot work that is already merged into main and so would go out with a
#    release before its testing has finished.
search_tickets "$testing_jql"
testing_tickets=$tickets
if [ -n "$testing_tickets" ]; then
  echo "release-flight-check: looking up the branches linked to each ticket in $testing_heading ..." >&2
fi
lookup_development "$testing_tickets" "pullrequest branch"
testing_development=$development

# Ticket links need the address people browse Jira at, which is not the API
# address when using a scoped token. JIRA_SITE_URL sets it; otherwise ask Jira.
site_url=${JIRA_SITE_URL%/}
if [ "$open_page" = yes ] && [ -z "$site_url" ]; then
  site_url=$(printf '%s\n' "$auth" |
    curl --silent --fail --max-time 20 \
      --header 'Accept: application/json' --config - \
      "$base_url/rest/api/2/serverInfo" 2>/dev/null |
    node -e '
let input = ""
process.stdin.on("data", (chunk) => (input += chunk))
process.stdin.on("end", () => {
  try {
    process.stdout.write(String(JSON.parse(input).baseUrl ?? ""))
  } catch {}
})
') || site_url=""
  if [ -z "$site_url" ]; then
    case "$base_url" in
      *api.atlassian.com*) ;;
      *) site_url=$base_url ;;
    esac
  fi
fi

# The report reads the release tickets, then a line marking where the tickets
# in testing start, then every pull request and branch.
printf '%s\n' "$release_tickets" '{"group":"testing"}' "$testing_tickets" \
  "$release_development" "$testing_development" |
  node "$(dirname "$0")/release-flight-check-report.mjs" \
    "$heading" "$open_page" "$site_url" "$testing_heading"
