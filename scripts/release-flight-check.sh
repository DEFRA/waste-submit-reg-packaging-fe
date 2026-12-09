#!/usr/bin/env sh
# Lists the Jira tickets waiting to be released (the 'Ready to Deploy' column)
# and the pull requests linked to each, in the terminal and as an HTML page
# opened in your browser. It also lists the tickets still being tested (the
# 'Testing' column) and flags any whose branches are already merged into main,
# because that work would go out with a release before its testing has
# finished. It only reads from Jira (GET requests); it never changes a ticket.
#
# It then reads the history of the main branch of every repository those pull
# requests belong to, from GitHub (scripts/release-flight-check-git.mjs), to
# show when each pull request was merged into main and what was merged around
# it: work that is not ready and is already in main goes out with anything
# merged after it. Tickets named by those commits that are neither waiting to
# be released nor being tested are looked up in Jira, to catch work in main for
# a ticket that is not done.
#
# Each ticket waiting to be released also gets a ticket status: incomplete when
# one of the fields that must be filled in before a release (by default
# 'Release Impact' and 'Test Exit Summary') is not set. The ticket is read with
# scripts/pr-review-jira.sh for this.
#
# From all of that each ticket waiting to be released gets a release status:
#   Ready      every pull request is merged, every required field is set, and
#              none of its commits in main is ahead of a commit for a ticket
#              that is not ready
#   Warning    the same, but some of its commits are ahead of such a commit, so
#              releasing it releases that work too
#   Not ready  a pull request is not merged or a required field is not set
#
#   npm run release-check                 list the tickets and open the page
#   npm run release-check -- --no-open    list the tickets in the terminal only
#
# The page is written to .cache/release-flight-check.html.
#
# Settings (the same ones scripts/pr-review-jira.sh uses). Set them as
# environment variables or as JIRA_*, GIT_* and GITHUB_* lines in the repo's
# .env file; an environment variable wins over .env.
#   JIRA_BASE_URL        https://api.atlassian.com/ex/jira/<cloudId> for a scoped
#                        read:jira-work token, or your Jira site URL
#   JIRA_API_TOKEN       your Jira API token (or a Data Center personal access token)
#   JIRA_EMAIL           your Jira Cloud account email; leave unset for a Data Center PAT
#   JIRA_PROJECT         optional project key (default SUB)
#   JIRA_RELEASE_STATUS  optional status to list (default "Ready to Deploy")
#   JIRA_JQL             optional JQL to use instead of the project and status above
#   JIRA_TESTING_STATUS  optional status of the tickets still being tested (default
#                        "In Review", the status behind the board's Testing column)
#   JIRA_REQUIRED_FIELDS optional comma-separated fields a ticket waiting to be
#                        released must have set, each a field's name as Jira
#                        shows it or its id, e.g. customfield_10100 (default
#                        "Release Impact,Test Exit Summary")
#   JIRA_SITE_URL        optional address you browse Jira at, for the page's ticket
#                        links, e.g. https://<your-site>.atlassian.net (default: asked
#                        from Jira)
#   GITHUB_TOKEN         optional GitHub token for reading main's history; needed
#                        for private repositories, and lifts GitHub's limit of 60
#                        requests an hour (a fine-grained token needs read access
#                        to Contents and Pull requests)
#   GITHUB_API_URL       optional GitHub API address (default https://api.github.com)
#   GIT_MAIN_BRANCH      optional branch releases are made from (default main;
#                        master is tried when a repository does not have it)
#   GIT_HISTORY_LIMIT    optional number of commits to read from each repository's
#                        main branch (default 100, at most 500)
#   GIT_HISTORY          optional; set to off to skip reading GitHub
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

# Pick up JIRA_*, GIT_* and GITHUB_* lines from .env. Only those lines are read
# and nothing in the file is executed, so the app's other settings stay out of
# this script.
env_file="$(dirname "$0")/../.env"
if [ -f "$env_file" ]; then
  carriage_return=$(printf '\r')
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line%"$carriage_return"}
    line=${line#export }
    case "$line" in
      JIRA_*=* | GIT_*=* | GITHUB_*=*) ;;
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
required_fields=${JIRA_REQUIRED_FIELDS:-Release Impact,Test Exit Summary}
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

fields="summary,status,issuetype,assignee,fixVersions,components"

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
    category: flat(fields.status?.statusCategory?.key),
    assignee: flat(fields.assignee?.displayName) || "Unassigned",
    fixVersions: (fields.fixVersions ?? []).map((v) => flat(v.name)).join(", ") || "-",
    components: (fields.components ?? []).map((c) => flat(c.name)).join(", ") || "-",
    componentNames: (fields.components ?? []).map((c) => flat(c.name)).filter(Boolean),
    versions: (fields.fixVersions ?? []).map((v) => ({ name: flat(v.name), open: !v.released && !v.archived })),
    summary: flat(fields.summary)
  }))
}
process.stdout.write(lines.join("\n") + "\n")
'

# search_tickets <jql> [quiet]: puts one JSON line per matching ticket in
# $tickets. Returns 2 when the search fails, saying so unless asked to be quiet.
search_tickets() {
  tickets=""
  cursor=""
  # Where curl's own error message goes: nowhere when asked to be quiet.
  if [ -n "$2" ]; then exec 3>/dev/null; else exec 3>&2; fi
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
        "$url" 2>&3) || {
      [ -n "$2" ] || echo "release-flight-check: Jira search failed for: $1" >&2
      return 2
    }

    page=$(printf '%s' "$response" | node --input-type=module -e "$read_page") || {
      [ -n "$2" ] || echo "release-flight-check: could not read the Jira response" >&2
      return 2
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

# The fields a ticket must have set before a release. They are asked for by
# name, but Jira reads a custom field by its id, so the ids are looked up in
# Jira's list of fields. Prints the ids, comma-separated, then the fields as
# JSON: each one's name and the Jira fields with that name (Jira allows several
# fields to share a name; none means Jira has no field called that).
read_required='
let input = ""
for await (const chunk of process.stdin) input += chunk
const known = JSON.parse(input)
if (!Array.isArray(known)) process.exit(1)
const flat = (value) => String(value ?? "").replace(/\s+/g, " ").trim()
const required = flat(process.argv[1]).split(",").map(flat).filter(Boolean).map((wanted) => {
  const fields = known
    .filter(({ id, name }) => id === wanted || flat(name).toLowerCase() === wanted.toLowerCase())
    .filter(({ id }) => /^\w+$/.test(id))
    .map(({ id, name }) => ({ id, name: String(name) }))
  return { name: flat(fields[0]?.name ?? wanted), fields }
})
const ids = new Set(required.flatMap(({ fields }) => fields.map(({ id }) => id)))
process.stdout.write([...ids].join(",") + "\n" + JSON.stringify(required) + "\n")
'

# Reads a ticket as printed by pr-review-jira.sh and prints one JSON line
# saying whether each required field is set, missing or unknown. Takes the
# ticket key and the fields as JSON from above. The ticket text ends with one
# section per field asked for, in the order asked: a blank line, the field's
# name and a colon, then its value, which is "(none)" when the field is empty.
read_fields='
let input = ""
for await (const chunk of process.stdin) input += chunk
const [key, spec] = process.argv.slice(1)
const required = JSON.parse(spec)
const asked = [...new Map(required.flatMap(({ fields }) => fields).map((field) => [field.id, field])).values()]
let text = input.replace(/\r/g, "").trimEnd() + "\n"
const values = new Map()
for (const { id, name } of asked.reverse()) {
  const [{ label, at }] = [name, id]
    .map((label) => ({ label, at: text.lastIndexOf("\n\n" + label + ":\n") }))
    .sort((a, b) => b.at - a.at)
  if (at < 0) break
  values.set(id, text.slice(at + label.length + 4).trim())
  text = text.slice(0, at)
}
const empty = ["", "(none)", "[]", "{}", "null"]
const fields = required.map(({ name, fields }) => {
  const read = fields.filter(({ id }) => values.has(id))
  const state = !read.length
    ? "unknown"
    : read.some(({ id }) => !empty.includes(values.get(id)))
      ? "set"
      : "missing"
  return { name, state }
})
console.log(JSON.stringify({ checkFor: key, fields }))
'

# check_fields <tickets>: puts one JSON line per ticket in $field_checks, saying
# whether its required fields are set. Each ticket is read with
# pr-review-jira.sh, with the required fields as its extra fields. A ticket
# that cannot be read is marked as unknown rather than stopping the check.
check_fields() {
  field_checks=""
  [ -n "$field_ids" ] || return 0
  for key in $(printf '%s\n' "$1" | sed -n 's/^{"id":"[^"]*","key":"\([A-Za-z0-9_-]*\)".*/\1/p'); do
    if issue=$(JIRA_EXTRA_FIELDS=$field_ids sh "$(dirname "$0")/pr-review-jira.sh" "$key" 2>/dev/null) &&
      row=$(printf '%s\n' "$issue" | node --input-type=module -e "$read_fields" "$key" "$field_spec"); then
      :
    else
      row="{\"checkFor\":\"$key\",\"unknown\":true}"
    fi
    field_checks="${field_checks:+$field_checks
}$row"
  done
}

# 1. The tickets waiting to be released, with their pull requests and whether
#    their required fields are set.
search_tickets "$jql" || exit 2
release_tickets=$tickets
field_ids=""
if [ -n "$release_tickets" ]; then
  if required=$(jira_get "$base_url/rest/api/2/field" |
    node --input-type=module -e "$read_required" "$required_fields" 2>/dev/null); then
    field_ids=$(printf '%s\n' "$required" | head -n 1)
    field_spec=$(printf '%s\n' "$required" | tail -n +2)
  fi
  if [ -z "$field_ids" ]; then
    echo "release-flight-check: could not find the fields '$required_fields' in Jira, so ticket status is not available" >&2
  else
    echo "release-flight-check: checking the fields '$required_fields' on each ticket in $heading ..." >&2
  fi
fi
check_fields "$release_tickets"
if [ -n "$release_tickets" ]; then
  echo "release-flight-check: looking up the pull requests linked to each ticket in $heading ..." >&2
fi
lookup_development "$release_tickets" "pullrequest"
release_development=$development

# 2. The tickets still being tested, with their pull requests and branches, to
#    spot work that is already merged into main and so would go out with a
#    release before its testing has finished.
search_tickets "$testing_jql" || exit 2
testing_tickets=$tickets
if [ -n "$testing_tickets" ]; then
  echo "release-flight-check: looking up the branches linked to each ticket in $testing_heading ..." >&2
fi
lookup_development "$testing_tickets" "pullrequest branch"
testing_development=$development

# 3. The history of main in every repository those pull requests belong to,
#    read from GitHub, and the tickets its commits name that are not
#    in either list above, looked up in Jira. A failure here is not fatal: the report is
#    made without the history, or with those tickets' status not known.
git_history=""
other_tickets=""
if [ "${GIT_HISTORY:-on}" != off ] && [ -n "$release_development$testing_development" ]; then
  echo "release-flight-check: reading the history of ${GIT_MAIN_BRANCH:-main} from GitHub ..." >&2
  git_history=$(printf '%s\n' "$release_tickets" "$testing_tickets" \
    "$release_development" "$testing_development" |
    node "$(dirname "$0")/release-flight-check-git.mjs" "$project") || {
    echo "release-flight-check: could not read GitHub, so the history of main is not shown" >&2
    git_history=""
  }

  other_keys=$(printf '%s\n' "$git_history" |
    sed -n 's/^{"git":"lookup","keys":"\([A-Za-z0-9_,-]*\)"}$/\1/p')
  if [ -n "$other_keys" ]; then
    echo "release-flight-check: looking up the other tickets named in that history ..." >&2
    # One search for them all; Jira refuses it when any one of the keys does
    # not exist, so then they are looked up one at a time.
    if search_tickets "key in ($other_keys)" quiet; then
      other_tickets=$tickets
    else
      for key in $(printf '%s' "$other_keys" | tr ',' ' '); do
        if search_tickets "key = $key" quiet && [ -n "$tickets" ]; then
          other_tickets="${other_tickets:+$other_tickets
}$tickets"
        fi
      done
    fi
  fi
fi

# 4. The fix versions that already exist in the project and are not released
#    yet, to warn about before another one is made. Prints one JSON line per
#    fix version. A failure here is not fatal: the report still names the fix
#    versions it finds on the tickets themselves.
read_versions='
let input = ""
for await (const chunk of process.stdin) input += chunk
const versions = JSON.parse(input)
if (!Array.isArray(versions)) process.exit(1)
const flat = (value) => String(value ?? "").replace(/\s+/g, " ").trim()
for (const { name, released, archived } of versions) {
  if (!released && !archived) console.log(JSON.stringify({ fixVersion: flat(name) }))
}
'
open_versions=$(jira_get "$base_url/rest/api/2/project/$project/versions" |
  node --input-type=module -e "$read_versions" 2>/dev/null) || open_versions=""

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
# in testing start, then one marking where the other tickets named in main's
# history start, then every pull request and branch, then the field checks,
# the fix versions not released yet and main's history.
printf '%s\n' "$release_tickets" '{"group":"testing"}' "$testing_tickets" \
  '{"group":"other"}' "$other_tickets" \
  "$release_development" "$testing_development" "$field_checks" \
  "$open_versions" "$git_history" |
  node "$(dirname "$0")/release-flight-check-report.mjs" \
    "$heading" "$open_page" "$site_url" "$testing_heading"
