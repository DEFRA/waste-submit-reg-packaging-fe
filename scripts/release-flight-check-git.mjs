// Reads the history of the main branch of every repository that has a pull
// request linked to the tickets found by scripts/release-flight-check.sh, so
// the report can show when each pull request was merged into main and what
// else was merged around it. It only reads from GitHub (GET requests).
//
//   node scripts/release-flight-check-git.mjs <jira project key>
//
// The tickets and their pull requests arrive on stdin, one JSON object per
// line, as scripts/release-flight-check.sh collects them. One JSON object per
// line is printed, each with a "git" value saying what it is:
//   - repo: a repository, the branch read and how many commits were read, or
//     why it could not be read;
//   - commit: a commit on that branch, newest first, with the pull requests it
//     merged, its tags and the ticket keys its message names;
//   - merge: a merged pull request whose commit is not among those read (it is
//     older, or it went into another branch), with when and where it merged;
//   - lookup: the ticket keys named by the commits that are not among the
//     tickets on stdin, comma-separated, for the caller to look up in Jira.
//
// Settings, from the environment (scripts/release-flight-check.sh reads them
// from .env):
//   GITHUB_TOKEN       optional token; needed for private repositories, and
//                      lifts GitHub's limit of 60 requests an hour
//   GITHUB_API_URL     optional API address (default https://api.github.com)
//   GIT_MAIN_BRANCH    optional branch to read (default main; master is tried
//                      when a repository does not have it)
//   GIT_HISTORY_LIMIT  optional number of commits to read from each
//                      repository (default 100, at most 500)
//
// A repository that cannot be read is reported as such and the rest carry on:
// this never fails the check.

const [project = ''] = process.argv.slice(2)
const token = process.env.GITHUB_TOKEN ?? ''
const api = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(
  /\/+$/,
  ''
)
const mainBranch = process.env.GIT_MAIN_BRANCH || 'main'
const limit = Math.min(
  500,
  Math.max(10, Number.parseInt(process.env.GIT_HISTORY_LIMIT, 10) || 100)
)
// Merged pull requests not found in the history are asked about one at a
// time; this caps how many, so a long list cannot use up the request limit.
const maxPullRequestLookups = 40

let input = ''
for await (const chunk of process.stdin) input += chunk
const records = input
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))

const listedKeys = new Set(
  records.filter((record) => record.key).map((record) => record.key)
)
const keyPattern = /^[A-Za-z][A-Za-z0-9_]*$/.test(project)
  ? new RegExp(`\\b${project}-\\d+\\b`, 'gi')
  : null

// The repositories to read, each with its linked pull requests by number.
const repos = new Map()
for (const record of records) {
  if (!record.ticketId || record.unknown || record.branchOnly) continue
  const ref = pullRequestRef(record.url)
  if (!ref) continue
  const id = ref.repo.toLowerCase()
  if (!repos.has(id)) repos.set(id, { repo: ref.repo, pulls: new Map() })
  repos.get(id).pulls.set(ref.number, record)
}

let pullRequestLookups = 0
const results = await Promise.all(
  [...repos.values()].map(({ repo, pulls }) =>
    readRepo(repo, pulls).catch((error) => [
      { git: 'repo', repo, state: 'unavailable', reason: reasonFor(error) }
    ])
  )
)
const lines = results.flat()

const otherKeys = new Set(
  lines.flatMap((line) => line.keys ?? []).filter((key) => !listedKeys.has(key))
)
if (otherKeys.size) {
  lines.push({ git: 'lookup', keys: [...otherKeys].sort().join(',') })
}
for (const line of lines) console.log(JSON.stringify(line))

// The repository and number in a pull request's address. Only an address on
// the GitHub that the API address belongs to counts, so the token is never
// used for a repository named by some other site's link.
function pullRequestRef(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const apiHost = new URL(api).host
  const sameSite =
    apiHost === 'api.github.com'
      ? parsed.host === 'github.com'
      : parsed.host === apiHost
  const match = /^\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)\/?$/.exec(parsed.pathname)
  if (parsed.protocol !== 'https:' || !sameSite || !match) return null
  return { repo: match[1], number: Number(match[2]) }
}

async function github(path) {
  if (!api.startsWith('https://')) {
    throw new Error('GITHUB_API_URL must start with https://')
  }
  const response = await fetch(`${api}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'release-flight-check',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok) {
    const error = new Error(`GitHub answered ${response.status}`)
    error.status = response.status
    error.limited = response.headers.get('x-ratelimit-remaining') === '0'
    throw error
  }
  return response.json()
}

function reasonFor(error) {
  if (error.limited || error.status === 429) {
    return token
      ? "GitHub's request limit was reached; try again later"
      : "GitHub's limit of 60 requests an hour without a token was reached; set GITHUB_TOKEN in .env"
  }
  if (error.status === 401) return 'GitHub refused GITHUB_TOKEN'
  if (error.status === 403 || error.status === 404) {
    return token
      ? 'not found, or GITHUB_TOKEN is not allowed to read it'
      : 'not found, or private; set GITHUB_TOKEN in .env to read a private repository'
  }
  return error.name === 'TimeoutError'
    ? 'GitHub did not answer in time'
    : error.message
}

function flat(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

// The pull request a commit on main merged, from the message GitHub writes:
// "Merge pull request #12 from ..." for a merge commit, or a title ending in
// "(#12)" for a squashed one.
function pullRequestOf(subject) {
  const match =
    /^Merge pull request #(\d+) from /.exec(subject) ??
    /\(#(\d+)\)$/.exec(subject)
  return match ? Number(match[1]) : null
}

// The ticket keys a commit names. A merge commit's subject is only the branch
// name, so the rest of its message (the pull request's title) is read too.
function keysIn(message, isMerge) {
  if (!keyPattern) return []
  const text = isMerge ? message : message.split('\n')[0]
  return [
    ...new Set((text.match(keyPattern) ?? []).map((key) => key.toUpperCase()))
  ]
}

async function readRepo(repo, pulls) {
  // The newest commits reachable from the branch, a page at a time.
  let branch = ''
  let found = []
  let lastError
  for (const candidate of new Set([mainBranch, 'master'])) {
    try {
      found = await commitsPage(repo, candidate, 1)
      branch = candidate
      break
    } catch (error) {
      if (![404, 409].includes(error.status)) throw error
      lastError = error
    }
  }
  if (!branch) throw lastError
  for (let page = 2; found.length < limit && found.length % 100 === 0; page++) {
    const next = await commitsPage(repo, branch, page)
    if (!next.length) break
    found.push(...next)
  }

  // Main's own history is the chain of first parents from its newest commit:
  // one commit per pull request merged, whichever way it was merged.
  const bySha = new Map(found.map((commit) => [commit.sha, commit]))
  const chain = []
  for (
    let commit = found[0];
    commit && chain.length < limit;
    commit = bySha.get(commit.parents?.[0]?.sha)
  ) {
    chain.push(commit)
  }

  const tags = new Map()
  try {
    for (const tag of await github(`/repos/${repo}/tags?per_page=100`)) {
      const sha = tag.commit?.sha
      tags.set(sha, [...(tags.get(sha) ?? []), flat(tag.name)])
    }
  } catch {
    // Tags are a help, not a need: the history is shown without them.
  }

  const commits = chain.map((commit) => {
    const message = String(commit.commit?.message ?? '')
    const [first, ...rest] = message.split('\n')
    const isMerge = (commit.parents ?? []).length > 1
    const number = pullRequestOf(flat(first))
    // GitHub's merge commits say only "Merge pull request #12 from branch";
    // the pull request's title, on the next line of text, says more.
    const title = flat(rest.find((line) => line.trim()))
    const subject =
      /^Merge pull request #\d+ from /.test(first) && title
        ? title
        : flat(first)
    return {
      git: 'commit',
      repo,
      sha: commit.sha,
      date: flat(commit.commit?.committer?.date),
      subject: subject.slice(0, 200),
      prs: number ? [number] : [],
      tags: tags.get(commit.sha) ?? [],
      keys: keysIn(message, isMerge),
      merge: isMerge,
      url: flat(commit.html_url)
    }
  })

  // A linked pull request that is merged but was not recognised in the
  // history: ask GitHub which commit it became, and when.
  const recognised = new Set(commits.flatMap((commit) => commit.prs))
  const merges = []
  for (const [number, pr] of pulls) {
    if (recognised.has(number) || flat(pr.status).toUpperCase() !== 'MERGED') {
      continue
    }
    if (pullRequestLookups >= maxPullRequestLookups) {
      merges.push({ git: 'merge', repo, pr: number, unknown: true })
      continue
    }
    pullRequestLookups++
    try {
      const detail = await github(`/repos/${repo}/pulls/${number}`)
      const commit = commits.find(({ sha }) => sha === detail.merge_commit_sha)
      if (commit && detail.base?.ref === branch) {
        commit.prs.push(number)
      } else {
        merges.push({
          git: 'merge',
          repo,
          pr: number,
          sha: flat(detail.merge_commit_sha),
          date: flat(detail.merged_at),
          base: flat(detail.base?.ref),
          onMain: detail.base?.ref === branch
        })
      }
    } catch {
      merges.push({ git: 'merge', repo, pr: number, unknown: true })
    }
  }

  const oldest = chain.at(-1)
  return [
    {
      git: 'repo',
      repo,
      branch,
      state: 'ok',
      read: chain.length,
      more: Boolean(oldest?.parents?.length)
    },
    ...commits,
    ...merges
  ]
}

function commitsPage(repo, branch, page) {
  return github(
    `/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=${Math.min(limit, 100)}&page=${page}`
  )
}
