// Reports the tickets found by scripts/release-flight-check.sh: prints them as
// tables and, when asked, writes an HTML page and opens it in the browser.
//
//   node scripts/release-flight-check-report.mjs <heading> <open: yes|no> \
//     [site url] [testing heading]
//
// Everything arrives on stdin, one JSON object per line:
//   - a ticket waiting to be released, until the line {"group":"testing"};
//   - after that line, a ticket still being tested, until the line
//     {"group":"other"};
//   - after that line, any other ticket that a commit in main names;
//   - a line with a ticketId is a pull request or branch linked to that ticket,
//     or says that the ticket's development work is unknown;
//   - a line with checkFor (a ticket key) says whether that ticket's required
//     fields are set;
//   - a line with fixVersion names a fix version in the project that is not
//     released yet;
//   - a line with git is part of the history of a repository's main branch,
//     as scripts/release-flight-check-git.mjs prints it.
// The site url is the address people browse Jira at; without it the page has no
// ticket links.
//
// The page's HTML lives in release-flight-check-report.html beside this file,
// which lists the {{placeholders}} filled in here.

import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [heading = '', openPage = 'no', siteUrl = '', testingHeading = ''] =
  process.argv.slice(2)
const templateFile = join(
  import.meta.dirname,
  'release-flight-check-report.html'
)
const pageFile = join(
  import.meta.dirname,
  '..',
  '.cache',
  'release-flight-check.html'
)

const releaseColumns = [
  ['Key', 'key'],
  ['Type', 'type'],
  ['Fix version', 'fixVersions'],
  ['Components', 'components'],
  ['Assignee', 'assignee'],
  ['PR status', 'mergeText'],
  ['Ticket status', 'ticketText'],
  ['Release status', 'releaseStatus'],
  ['Summary', 'summary']
]
// The states of a commit that belongs to a listed ticket or to one that is
// not ready; the rest (done, not known, no ticket) are background.
const listedStates = ['yes', 'warn', 'no']
// The repositories listed first, in this order, ahead of the others, which
// follow in alphabetical order. On the page a gap separates the two groups.
const pinnedRepos = [
  'waste-submit-reg-packaging-fe',
  'waste-submit-reg-packaging-api'
]

const releaseStatuses = { yes: 'Ready', warn: 'Warning', no: 'Not ready' }
// The icon the page shows for each status, by the name it has in the page.
const releaseIcons = { yes: 'check', warn: 'warning', no: 'cross' }
const ticketIcons = { ok: 'check', incomplete: 'warning', unknown: 'unknown' }
const fieldIcons = { set: 'check', missing: 'cross', unknown: 'unknown' }
const mergeIcons = {
  all: 'check',
  some: 'partial',
  none: 'cross',
  empty: 'none',
  unknown: 'unknown'
}

const testingColumns = [
  ['Key', 'key'],
  ['Type', 'type'],
  ['Components', 'components'],
  ['Assignee', 'assignee'],
  ['Branches', 'mainText'],
  ['Summary', 'summary']
]

let input = ''
for await (const chunk of process.stdin) input += chunk
const records = input
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))

const grouped = { release: [], testing: [], other: [] }
let group = 'release'
for (const record of records) {
  if (record.group) group = record.group
  else if (record.key) grouped[group].push(record)
}

const checked = grouped.release.map((ticket) =>
  withTicketStatus(withPullRequests(ticket))
)

// Where each ticket stands, for marking the commits in main that belong to
// it: ready (waiting to be released, with every pull request merged and every
// required field set); not ready (waiting to be released with one of those
// still to do, still being tested, or in any other status that is not done);
// or done.
// The history then turns ready into warning for a ticket merged after work
// that is not ready.
const standing = new Map()
for (const ticket of grouped.other) {
  standing.set(
    ticket.key,
    ticket.category === 'done'
      ? { state: 'done', label: ticket.status || 'Done' }
      : { state: 'no', label: ticket.status || 'Not done' }
  )
}
for (const ticket of grouped.testing) {
  standing.set(ticket.key, { state: 'no', label: 'Still being tested' })
}
for (const ticket of checked) {
  const todo = thingsToDo(ticket)
  standing.set(
    ticket.key,
    todo.length
      ? { state: 'no', label: todo.join(' · ') }
      : { state: 'yes', label: releaseStatuses.yes }
  )
}
const history = readHistory()

// The tickets waiting to be released, each with its release status, which
// needs the history: ready, warning or not ready.
const tickets = checked.map((ticket) => withReleaseStatus(ticket))

// A ticket still being tested also counts as merged to main when a commit in
// main names it, even if Jira shows no merged pull request for it.
const testingTickets = grouped.testing
  .map((ticket) => withBranches(ticket))
  .map((ticket) =>
    ticket.mainState === 'merged' || !history.inMain.has(ticket.key)
      ? ticket
      : {
          ...ticket,
          mainState: 'merged',
          mainStatus: 'Merged to main',
          // Some of its work is in main, though no branch is known to be.
          mainMerge: 'some',
          mainIcon: mergeIcons.some,
          mainCount: '',
          mainText: 'Merged to main (named by commits)',
          branchSummary: `commits in main name this ticket (${reposWith(ticket.key)})`
        }
  )

// Tickets waiting to be released with a required field not set.
const incomplete = tickets.filter(
  (ticket) => ticket.ticketState === 'incomplete'
)
const incompleteText = incomplete.length
  ? `${countOf(incomplete)} waiting to be released ${incomplete.length === 1 ? 'has' : 'have'} fields not set: ${incomplete.map((ticket) => `${ticket.key} (${ticket.missingFields})`).join(', ')}`
  : ''

// Tickets still being tested whose work is already in main.
const flagged = testingTickets.filter((ticket) => ticket.mainState === 'merged')
const flaggedText = flagged.length
  ? `${countOf(flagged)} still in testing already ${flagged.length === 1 ? 'has' : 'have'} work merged into main: ${flagged.map((ticket) => ticket.key).join(', ')}`
  : ''

// What the next fix version should include, in three groups, by release
// status. Ready: the tickets waiting to be released with every pull request
// merged, every required field set and no work that is not ready merged
// before them. Warning: those that would be ready but were merged after work
// that is not ready. Needs attention: the tickets waiting to be released that
// are not ready, and the flagged tickets, whose work is in main and so will go
// out too although they are still being tested. Each says what is left to do.
const suggest = (ticket) => ({
  ...ticket,
  ready: ticket.releaseState,
  readyStatus: ticket.releaseStatus,
  readyIcon: ticket.releaseIcon,
  note: ticket.releaseNote
})
const ready = tickets
  .filter((ticket) => ticket.releaseState === 'yes')
  .map(suggest)
const warned = tickets
  .filter((ticket) => ticket.releaseState === 'warn')
  .map(suggest)

// Tickets that are neither waiting to be released nor being tested, are not
// done, and have commits in main.
const stray = grouped.other.filter(
  (ticket) => ticket.category !== 'done' && history.inMain.has(ticket.key)
)
const strayText = stray.length
  ? `${countOf(stray)} that ${stray.length === 1 ? 'is' : 'are'} neither waiting to be released nor being tested ${stray.length === 1 ? 'is not done but has' : 'are not done but have'} work in main: ${stray.map((ticket) => `${ticket.key} (${ticket.status}, in ${reposWith(ticket.key)})`).join(', ')}`
  : ''

// Tickets with a warning were merged after work that is not ready: releasing
// one of them releases that work too.
const heldText = warned.length
  ? `${countOf(warned)} would be ready but ${warned.length === 1 ? 'was' : 'were'} merged after work that is not ready, so releasing ${warned.length === 1 ? 'it' : 'them'} releases that work too: ${warned.map((ticket) => `${ticket.key} (after ${ticket.carried})`).join(', ')}`
  : ''
const attention = [
  ...tickets.filter((ticket) => ticket.releaseState === 'no').map(suggest),
  ...flagged
    .filter((ticket) => !tickets.some((waiting) => waiting.key === ticket.key))
    .map((ticket) => ({
      ...ticket,
      ready: 'no',
      readyStatus: releaseStatuses.no,
      readyIcon: releaseIcons.no,
      note: ticket.mainCount
        ? `Still being tested, but ${ticket.mainCount} branches are already merged into main`
        : `Still being tested, but commits in main name it (${reposWith(ticket.key)})`
    })),
  ...stray.map((ticket) => ({
    ...ticket,
    ready: 'no',
    readyStatus: releaseStatuses.no,
    readyIcon: releaseIcons.no,
    note: `${ticket.status}, but commits in main name it (${reposWith(ticket.key)})`
  }))
]
const suggestedSummary =
  ready.length || warned.length || attention.length
    ? [
        `${countOf(ready)} ready`,
        warned.length ? `${countOf(warned)} with a warning` : '',
        `${countOf(attention)} with something still to do`
      ]
        .filter(Boolean)
        .join(', ')
    : ''

// Fix versions that already exist and are not released yet, to check before
// another one is made: those in the project, and any on a ticket listed here.
// Each is named with the listed tickets it holds.
const listed = [...tickets, ...testingTickets]
const openVersions = [
  ...new Set([
    ...records.map((record) => record.fixVersion).filter(Boolean),
    ...listed.flatMap((ticket) =>
      (ticket.versions ?? [])
        .filter((version) => version.open)
        .map((version) => version.name)
    )
  ])
].map((name) => {
  const keys = new Set(
    listed
      .filter((ticket) =>
        (ticket.versions ?? []).some((version) => version.name === name)
      )
      .map((ticket) => ticket.key)
  )
  return keys.size ? `${name} (holds ${[...keys].join(', ')})` : name
})
const versionText = openVersions.length
  ? `${openVersions.length} fix ${openVersions.length === 1 ? 'version already exists and is' : 'versions already exist and are'} not released yet: ${openVersions.join(', ')}`
  : ''

printTable(tickets, releaseColumns, heading)
console.log('')
printTable(testingTickets, testingColumns, testingHeading)
if (incompleteText) {
  console.log(`\nrelease-flight-check: WARNING: ${incompleteText}`)
}
if (flaggedText) console.log(`\nrelease-flight-check: WARNING: ${flaggedText}`)
if (strayText) console.log(`\nrelease-flight-check: WARNING: ${strayText}`)
printHistory()
if (heldText) console.log(`\nrelease-flight-check: WARNING: ${heldText}`)

console.log('\nrelease-flight-check: suggested for the next fix version')
console.log(
  `  Ready (all pull requests merged, ticket fields set, not merged after work that is not ready): ${ready.map((ticket) => ticket.key).join(', ') || 'none'}`
)
printSuggested(
  'Warning (would be ready, but releasing it releases work that is not ready)',
  warned
)
printSuggested('Needs attention', attention)
if (versionText) console.log(`\nrelease-flight-check: WARNING: ${versionText}`)

if (openPage === 'yes') {
  mkdirSync(join(pageFile, '..'), { recursive: true })
  writeFileSync(pageFile, renderPage(readFileSync(templateFile, 'utf8')))
  console.log(`\nrelease-flight-check: opening ${pageFile}`)
  openInBrowser(pageFile)
}

function countOf(list) {
  return `${list.length} ${list.length === 1 ? 'ticket' : 'tickets'}`
}

// Prints one group of the suggestion, a line per ticket saying why it is
// there; nothing when the group is empty.
function printSuggested(title, group) {
  if (!group.length) return
  const width = Math.max(...group.map((ticket) => ticket.key.length))
  console.log(`  ${title}:`)
  for (const ticket of group) {
    console.log(`    ${ticket.key.padEnd(width)}  ${ticket.note}`)
  }
}

function when(date) {
  const parsed = new Date(date)
  return Number.isNaN(parsed.getTime())
    ? ''
    : parsed.toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short'
      })
}

// A pull request's repository and number as one word, from its address, e.g.
// "defra/my-repo#12". It is how a pull request in Jira is matched to a commit.
function pullRequestId(url) {
  const match = /^https:\/\/[^/]+\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/.exec(
    url ?? ''
  )
  return match ? `${match[1].toLowerCase()}#${match[2]}` : ''
}

// The repositories whose main branch has commits for a ticket, in words.
function reposWith(key) {
  return [...(history.inMain.get(key) ?? [])].join(', ')
}

// For a ticket with nothing left to do: the work that is not ready and was
// merged before it, in words, e.g. "SUB-125 in my-repo"; empty when there is
// none.
function carriedBy(ticket) {
  return (history.carried.get(ticket.key) ?? [])
    .map(({ repo, keys }) => `${keys.join(', ')} in ${repo}`)
    .join('; ')
}

// For a ticket waiting to be released: adds its release status.
//   - Not ready: a pull request is not merged or a required field is not set
//     (or either could not be read).
//   - Warning: nothing is left to do on the ticket, but one of its commits in
//     main is ahead of a commit for a ticket that is not ready, so releasing
//     it releases that work too.
//   - Ready: neither of those.
// releaseNote says why, and carried names the work a warning is about.
function withReleaseStatus(ticket) {
  const todo = thingsToDo(ticket)
  const carried = todo.length ? '' : carriedBy(ticket)
  const releaseState = todo.length ? 'no' : carried ? 'warn' : 'yes'
  const releaseNote = {
    yes:
      `${ticket.mergeCount} pull requests merged · ticket fields set` +
      (ticket.fixVersions === '-' ? '' : ` · now in ${ticket.fixVersions}`),
    warn: `Merged after ${carried}, which is not ready`,
    no: todo.join(' · ')
  }[releaseState]

  return {
    ...ticket,
    carried,
    releaseState,
    releaseStatus: releaseStatuses[releaseState],
    releaseIcon: releaseIcons[releaseState],
    releaseNote
  }
}

// The history of each repository's main branch, as read from GitHub: one row
// per commit, newest first, each with the tickets it belongs to and where
// they stand. A commit belongs to a ticket when it merged a pull request
// linked to the ticket in Jira, or when its message names the ticket.
//
// Also worked out here: when each pull request was merged (merges), the
// repositories whose main has commits for each ticket (inMain), and for each
// ticket with nothing left to do the not-ready work merged before it
// (carried). Work is not ready when its ticket is not ready. A ticket that
// carries such work in any repository has a warning, and its commits are
// marked with it in every repository.
function readHistory() {
  const rank = { no: 5, warn: 4, yes: 3, unknown: 2, done: 1, none: 0 }
  const merges = new Map()
  const inMain = new Map()
  const carried = new Map()

  const linkedTickets = new Map()
  const linkedPullRequests = new Map()
  for (const ticket of [...grouped.release, ...grouped.testing]) {
    for (const pr of linkedWork(ticket).pullRequests) {
      const id = pullRequestId(pr.url)
      if (!id) continue
      linkedTickets.set(id, [...(linkedTickets.get(id) ?? []), ticket.key])
      linkedPullRequests.set(id, pr)
    }
  }

  const repos = records
    .filter((record) => record.git === 'repo')
    .sort(
      (a, b) =>
        pinnedRank(a.repo) - pinnedRank(b.repo) || a.repo.localeCompare(b.repo)
    )
    .map((repo) => {
      const name = shortRepo(repo.repo)
      const id = (number) => `${repo.repo.toLowerCase()}#${number}`
      if (repo.state !== 'ok') return { ...repo, name, rows: [], shown: [] }

      // Merged pull requests whose commit is older than the history read go
      // below it, oldest last; those merged into another branch are not in
      // main at all, and are named in a note.
      const older = []
      const elsewhere = []
      for (const merge of records) {
        if (merge.git !== 'merge' || merge.repo !== repo.repo) continue
        if (merge.unknown) continue
        merges.set(id(merge.pr), { ...merge, tag: '' })
        if (!merge.onMain) {
          const keys = (linkedTickets.get(id(merge.pr)) ?? []).join(', ')
          elsewhere.push(
            `#${merge.pr} (${keys}) into ${merge.base} on ${when(merge.date)}`
          )
          continue
        }
        older.push({
          sha: merge.sha,
          date: merge.date,
          subject: linkedPullRequests.get(id(merge.pr))?.title ?? '',
          prs: [merge.pr],
          tags: [],
          keys: [],
          url: '',
          kind: 'older'
        })
      }
      older.sort((a, b) => b.date.localeCompare(a.date))

      const rows = [
        ...records
          .filter(
            (record) => record.git === 'commit' && record.repo === repo.repo
          )
          .map((commit) => ({
            ...commit,
            kind: commit.merge ? 'merge' : 'commit'
          })),
        ...older
      ].map((commit) => {
        const keys = new Set([
          ...commit.prs.flatMap(
            (number) => linkedTickets.get(id(number)) ?? []
          ),
          ...commit.keys
        ])
        const on = [...keys].map((key) => ({
          key,
          ...(standing.get(key) ?? { state: 'unknown', label: 'Not known' })
        }))
        return {
          ...commit,
          on,
          notReady: on
            .filter((ticket) => ticket.state === 'no')
            .map((ticket) => ticket.key)
        }
      })

      // Oldest first: the not-ready work each commit sits on top of.
      const below = new Set()
      for (const row of rows.toReversed()) {
        row.before = [...below]
        for (const key of row.notReady) below.add(key)
        row.above = below.size > 0
      }

      for (const row of rows) {
        for (const number of row.prs) {
          merges.set(id(number), {
            date: row.date,
            base: repo.branch,
            onMain: true,
            tag: row.tags[0] ?? ''
          })
        }
        for (const ticket of row.on) {
          if (!inMain.has(ticket.key)) inMain.set(ticket.key, new Set())
          const seen = inMain.get(ticket.key).has(name)
          inMain.get(ticket.key).add(name)
          // The ticket's newest commit here: releasing the ticket means
          // releasing main up to it, with everything not ready beneath it.
          if (seen || ticket.state !== 'yes') continue
          const keys = [...new Set([...row.before, ...row.notReady])]
          if (keys.length) {
            carried.set(ticket.key, [
              ...(carried.get(ticket.key) ?? []),
              { repo: name, keys }
            ])
          }
        }
      }

      // Where the not-ready work starts, and the last commit before it.
      const start = rows.findLastIndex((row) => row.notReady.length)
      const first = rows[start]
      const clean = first?.kind === 'older' ? undefined : rows[start + 1]
      if (clean && first) {
        clean.mark = 'Last commit before work that is not ready'
      }
      const note = !first
        ? `Nothing in the last ${repo.read} commits of ${repo.branch} belongs to a ticket that is not ready.`
        : `Work that is not ready starts at ${shortSha(first.sha)} (${first.notReady.join(', ')}), merged ${when(first.date)}. ` +
          (clean
            ? `The last commit before it is ${shortSha(clean.sha)}${clean.tags[0] ? ` (${clean.tags[0]})` : ''}, from ${when(clean.date)}.`
            : 'That is as far back as the history read goes, so the commit before it is not shown.')

      return {
        ...repo,
        name,
        rows,
        note,
        alert: Boolean(first),
        elsewhere: elsewhere.length
          ? `Merged into another branch, so not in ${repo.branch}: ${elsewhere.join('; ')}.`
          : ''
      }
    })

  // Now that every repository is read, the tickets that carry not-ready work
  // are known: they have a warning. Each commit takes the status of the worst
  // of its tickets.
  for (const repo of repos) {
    for (const row of repo.rows) {
      row.on = row.on
        .map((ticket) =>
          carried.has(ticket.key)
            ? { ...ticket, state: 'warn', label: releaseStatuses.warn }
            : ticket
        )
        .sort(
          (a, b) =>
            rank[b.state] - rank[a.state] ||
            a.key.localeCompare(b.key, undefined, { numeric: true })
        )
      const { state, label } = row.on[0] ?? { state: 'none', label: '' }
      row.state = state
      // With several tickets, say which one the status is about.
      row.label =
        row.on.length > 1 && listedStates.includes(state)
          ? `${row.on[0].key}: ${label}`
          : label
    }
    repo.shown = shownRows(repo.rows)
  }

  return { repos, merges, inMain, carried }
}

// The rows of a repository's graph: the commits that belong to a listed
// ticket or to one that is not ready, each with a neighbour either side, and
// the newest commit; the runs of other commits in between are counted, not
// listed.
function shownRows(rows) {
  const matters = (row) => listedStates.includes(row?.state)
  const shown = []
  let hidden = 0
  const flush = () => {
    if (hidden) {
      shown.push({
        kind: 'gap',
        state: 'none',
        above: shown.at(-1)?.above ?? false,
        subject: `${hidden} other ${hidden === 1 ? 'commit' : 'commits'}`
      })
    }
    hidden = 0
  }
  rows.forEach((row, i) => {
    if (
      i === 0 ||
      matters(row) ||
      matters(rows[i - 1]) ||
      matters(rows[i + 1])
    ) {
      flush()
      shown.push(row)
    } else {
      hidden++
    }
  })
  flush()
  return shown
}

function shortSha(sha) {
  return String(sha ?? '').slice(0, 7)
}

// Prints, for each repository, the commits in main that belong to a listed
// ticket or to a ticket that is not ready, newest first.
function printHistory() {
  if (!history.repos.length) return
  console.log('\nrelease-flight-check: merged into main, newest first')

  for (const repo of history.repos) {
    if (repo.state !== 'ok') {
      console.log(`\n  ${repo.repo}: could not be read (${repo.reason})`)
      continue
    }
    console.log(`\n  ${repo.repo} (${repo.branch})`)

    const cells = repo.rows
      .filter((row) => listedStates.includes(row.state))
      .map((row) => [
        row.date.slice(0, 16).replace('T', ' '),
        shortSha(row.sha),
        row.tags[0] ?? '-',
        row.prs.map((number) => `#${number}`).join(' ') || '-',
        row.on.map((ticket) => ticket.key).join(' '),
        row.label +
          (row.state === 'warn' && row.before.length
            ? ' (after work not ready)'
            : '')
      ])
    if (cells.length) {
      const columns = [
        'Merged (UTC)',
        'Commit',
        'Tag',
        'PR',
        'Ticket',
        'Status'
      ]
      const widths = columns.map((name, i) =>
        Math.max(name.length, ...cells.map((row) => row[i].length))
      )
      const line = (row) =>
        `    ${row.map((cell, i) => cell.padEnd(widths[i])).join('  ')}`.trimEnd()
      console.log(line(columns))
      console.log(line(widths.map((width) => '-'.repeat(width))))
      for (const row of cells) console.log(line(row))
    }
    console.log(`    ${repo.note}`)
    if (repo.elsewhere) console.log(`    ${repo.elsewhere}`)
  }
}

// What Jira's Development panel holds for a ticket: its pull requests, its
// branches that have no pull request, and whether the lookup failed.
function linkedWork(ticket) {
  const linked = records.filter((record) => record.ticketId === ticket.id)
  const unknown = !ticket.id || linked.some((record) => record.unknown)
  const found = linked.filter((record) => !record.unknown)

  const pullRequests = [
    ...new Map(
      found.filter((item) => !item.branchOnly).map((pr) => [pr.url, pr])
    ).values()
  ]
  const hasPullRequest = new Set(
    pullRequests.map((pr) => `${pr.repo} ${pr.branch}`)
  )
  const branches = found.filter(
    (item) =>
      item.branchOnly && !hasPullRequest.has(`${item.repo} ${item.branch}`)
  )

  return { unknown, pullRequests, branches }
}

function byRepoThenNumber(a, b) {
  return (
    a.repo.localeCompare(b.repo) ||
    (a.number ?? '').localeCompare(b.number ?? '', undefined, {
      numeric: true
    })
  )
}

// Open pull requests first and merged ones last, so what still needs
// attention is at the top.
function statusOrder(status) {
  return status === 'OPEN' ? 0 : status === 'MERGED' ? 2 : 1
}

// Says whether all, some or none of a ticket's pull requests are merged.
function mergeProgress(pullRequests, unknown) {
  if (unknown) return { mergeState: 'unknown', mergeStatus: 'Not available' }
  if (!pullRequests.length) {
    return { mergeState: 'empty', mergeStatus: 'No pull requests' }
  }

  const merged = pullRequests.filter((pr) => pr.status === 'MERGED').length
  const mergeState =
    merged === pullRequests.length ? 'all' : merged ? 'some' : 'none'
  const mergeStatus = {
    all: 'All merged',
    some: 'Some merged',
    none: 'None merged'
  }[mergeState]

  return {
    mergeState,
    mergeStatus,
    mergeCount: `${merged} of ${pullRequests.length}`
  }
}

// For a ticket waiting to be released: adds its pull requests, a one-line
// summary of them, e.g. "1 open, 2 merged", and how far they are merged.
function withPullRequests(ticket) {
  const { unknown, pullRequests } = linkedWork(ticket)
  pullRequests.sort(
    (a, b) =>
      statusOrder(a.status) - statusOrder(b.status) || byRepoThenNumber(a, b)
  )

  const counts = new Map()
  for (const { status } of pullRequests) {
    counts.set(status, (counts.get(status) ?? 0) + 1)
  }
  const prSummary = unknown
    ? 'could not be read from Jira'
    : [...counts]
        .map(([status, total]) => `${total} ${status.toLowerCase()}`)
        .join(', ') || 'none linked to this ticket'

  const {
    mergeState,
    mergeStatus,
    mergeCount = ''
  } = mergeProgress(pullRequests, unknown)
  const mergeText = mergeCount ? `${mergeStatus} (${mergeCount})` : mergeStatus

  return {
    ...ticket,
    pullRequests,
    prSummary,
    mergeState,
    mergeStatus,
    mergeIcon: mergeIcons[mergeState],
    mergeCount,
    mergeText
  }
}

// What is left to do on a ticket waiting to be released before it is ready:
// pull requests to merge and fields to fill in. Empty when it is ready.
function thingsToDo(ticket) {
  const unmerged = ticket.pullRequests.filter(
    (pr) => pr.status !== 'MERGED'
  ).length
  const pullRequests = {
    all: '',
    empty: 'No pull requests linked',
    unknown: 'Pull requests could not be read from Jira'
  }[ticket.mergeState]
  const fields = {
    ok: '',
    incomplete: `${ticket.missingFields} not set`,
    unknown: 'Ticket fields could not be read from Jira'
  }[ticket.ticketState]

  return [
    pullRequests ??
      `${unmerged} pull ${unmerged === 1 ? 'request' : 'requests'} not merged`,
    fields
  ].filter(Boolean)
}

// For a ticket waiting to be released: adds its ticket status, incomplete when
// a field that must be filled in before a release is not set, and the fields
// that were checked.
function withTicketStatus(ticket) {
  const check = records.find((record) => record.checkFor === ticket.key)
  const fieldChecks = (check?.fields ?? []).map(({ name, state }) => ({
    fieldName: name,
    fieldState: state,
    fieldStatus: { set: 'set', missing: 'not set' }[state] ?? 'not available',
    fieldIcon: fieldIcons[state] ?? fieldIcons.unknown
  }))

  const missingFields = fieldChecks
    .filter((field) => field.fieldState === 'missing')
    .map((field) => field.fieldName)
    .join(', ')
  const allSet =
    fieldChecks.length > 0 &&
    fieldChecks.every((field) => field.fieldState === 'set')
  const ticketState = missingFields ? 'incomplete' : allSet ? 'ok' : 'unknown'
  const ticketStatus = {
    ok: 'OK',
    incomplete: 'Incomplete',
    unknown: 'Not available'
  }[ticketState]
  const ticketNote = {
    ok: 'all set',
    incomplete: `${missingFields} not set`,
    unknown: 'could not be read from Jira'
  }[ticketState]

  return {
    ...ticket,
    fieldChecks,
    missingFields,
    ticketState,
    ticketStatus,
    ticketIcon: ticketIcons[ticketState],
    ticketNote,
    ticketText: missingFields ? `Incomplete: ${ticketNote}` : ticketStatus
  }
}

// A branch counts as in main when its pull request into main is merged.
function isInMain(pr) {
  return pr.status === 'MERGED' && ['main', 'master'].includes(pr.target)
}

// For a ticket still being tested: adds its branches (each pull request's
// branch, plus branches with no pull request) and whether any is already
// merged into main.
function withBranches(ticket) {
  const {
    unknown,
    pullRequests,
    branches: withoutPullRequest
  } = linkedWork(ticket)

  const branches = [
    ...pullRequests.map((pr) => ({
      ...pr,
      inMain: isInMain(pr),
      flow: pr.target ? `${pr.branch} → ${pr.target}` : pr.branch,
      statusText: isInMain(pr) ? 'in main' : pr.status.toLowerCase(),
      state: isInMain(pr) ? 'inmain' : pr.status.toLowerCase()
    })),
    ...withoutPullRequest.map((branch) => ({
      ...branch,
      inMain: false,
      flow: branch.branch,
      statusText: 'no pull request',
      state: 'nopr'
    }))
  ].sort((a, b) => b.inMain - a.inMain || byRepoThenNumber(a, b))

  const inMain = branches.filter((branch) => branch.inMain).length
  const mainCount =
    !unknown && branches.length ? `${inMain} of ${branches.length}` : ''
  const [mainState, mainStatus] = unknown
    ? ['unknown', 'Not available']
    : !branches.length
      ? ['empty', 'No branches']
      : inMain
        ? ['merged', 'Merged to main']
        : ['clear', 'Not merged']
  const branchSummary = unknown
    ? 'could not be read from Jira'
    : mainCount
      ? `${mainCount} merged into main`
      : 'none linked to this ticket'
  // How many of the branches are in main, in the words used for a ticket's
  // pull requests, so the page can show it with the same icons.
  const mainMerge =
    mainState === 'merged'
      ? inMain === branches.length
        ? 'all'
        : 'some'
      : { clear: 'none', empty: 'empty', unknown: 'unknown' }[mainState]

  return {
    ...ticket,
    branches,
    mainState,
    mainStatus,
    mainMerge,
    mainIcon: mergeIcons[mainMerge],
    mainCount,
    mainText: mainCount ? `${mainStatus} (${mainCount})` : mainStatus,
    branchSummary
  }
}

function printTable(rows, columns, title) {
  if (!rows.length) {
    console.log(`release-flight-check: no tickets in ${title}`)
    return
  }

  const widths = columns.map(([name, field]) =>
    Math.max(name.length, ...rows.map((ticket) => ticket[field].length))
  )
  const line = (cells) =>
    cells
      .map((cell, i) =>
        i === cells.length - 1 ? cell : cell.padEnd(widths[i])
      )
      .join('  ')

  console.log(`release-flight-check: ${countOf(rows)} in ${title}\n`)
  console.log(line(columns.map(([name]) => name)))
  console.log(line(widths.map((width) => '-'.repeat(width))))
  for (const ticket of rows) {
    console.log(line(columns.map(([, field]) => ticket[field])))
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

// Replaces each {{name}} that has a value, HTML-escaped. Names without a value
// are left alone, and text put in is never looked at again for placeholders.
function fill(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (placeholder, name) =>
    typeof values[name] === 'string' || typeof values[name] === 'number'
      ? escapeHtml(values[name])
      : placeholder
  )
}

// Replaces the markup between <!-- name --> and <!-- /name --> with one copy
// per item, each filled in by render.
function repeat(template, name, items, render) {
  const block = new RegExp(
    `[ \\t]*<!-- ${name} -->\\r?\\n?([\\s\\S]*?)[ \\t]*<!-- /${name} -->\\r?\\n?`
  )
  return template.replace(block, (_, markup) =>
    items.map((item) => render(markup, item)).join('')
  )
}

function webUrl(url) {
  return /^https?:\/\//.test(url) ? url : ''
}

function ticketUrl(ticket) {
  return webUrl(
    `${siteUrl.replace(/\/+$/, '')}/browse/${encodeURIComponent(ticket.key)}`
  )
}

function shortRepo(repo) {
  return repo.replace(/^.*\//, '')
}

// When a merged pull request went in, e.g. "3 Dec 2026, 14:05 · 0.31.0" (the
// tag on its commit, when there is one); empty when it is not merged or
// GitHub was not read. One merged into a branch other than main says so.
function mergedWhen(pr) {
  const merge = history.merges.get(pullRequestId(pr.url))
  if (!merge || !when(merge.date)) return ''
  return merge.onMain
    ? [when(merge.date), merge.tag].filter(Boolean).join(' · ')
    : `${when(merge.date)}, into ${merge.base}`
}

function renderPullRequest(markup, pr) {
  return fill(markup, {
    prWhen: mergedWhen(pr),
    prUrl: webUrl(pr.url),
    prRepo: shortRepo(pr.repo),
    prNumber: pr.number,
    prTitle: pr.title,
    prStatus: pr.status.toLowerCase(),
    prState: pr.status.toLowerCase().replace(/[^a-z]/g, '')
  })
}

// A ticket's row and the detail under it, with the ticket's own values filled
// in: its link, and its components, one copy of the markup between the
// "component" comments each, or the word "none" when it has no components.
function fillTicket(markup, ticket) {
  const names = ticket.componentNames ?? []
  const filled = fill(markup, {
    ...ticket,
    url: ticketUrl(ticket),
    componentNone: names.length ? '' : 'none'
  })
  return repeat(filled, 'component', names, (inner, componentName) =>
    fill(inner, { componentName })
  )
}

function renderTicket(markup, ticket) {
  const withFields = repeat(
    fillTicket(markup, ticket),
    'field',
    ticket.fieldChecks,
    fill
  )
  return repeat(withFields, 'pr', ticket.pullRequests, renderPullRequest)
}

function renderBranch(markup, branch) {
  return fill(markup, {
    branchWhen: branch.number ? mergedWhen(branch) : '',
    branchUrl: webUrl(branch.url),
    branchRepo: shortRepo(branch.repo),
    branchNumber: branch.number ?? '',
    branchFlow: branch.flow,
    branchTitle: branch.title ?? '',
    branchStatus: branch.statusText,
    branchState: branch.state.replace(/[^a-z]/g, '')
  })
}

function renderTestingTicket(markup, ticket) {
  return repeat(
    fillTicket(markup, ticket),
    'branch',
    ticket.branches,
    renderBranch
  )
}

function renderCommit(markup, row) {
  const filled = fill(markup, {
    commitKind: row.kind,
    commitState: row.state,
    commitAbove: row.above ? 'yes' : 'no',
    commitDate: when(row.date),
    commitSha: shortSha(row.sha),
    commitUrl: webUrl(row.url ?? ''),
    commitTag: row.tags?.[0] ?? '',
    commitPr: (row.prs ?? []).map((number) => `#${number}`).join(' '),
    // A commit for a listed ticket shows the ticket's release status as an
    // icon; one that is not ready also says why, in words. The rest (done,
    // not known) have no release status, only words.
    commitIcon: releaseIcons[row.state] ?? '',
    commitRelease: releaseStatuses[row.state] ?? '',
    commitTitle:
      row.state === 'no'
        ? `${releaseStatuses.no}: ${row.label}`
        : (row.label ?? ''),
    commitStatus: ['yes', 'warn'].includes(row.state) ? '' : (row.label ?? ''),
    commitSubject: row.subject,
    commitMark: row.mark ?? '',
    commitNote: row.kind === 'older' ? 'older than the history read' : ''
  })
  return repeat(filled, 'on', row.on ?? [], (inner, ticket) =>
    fill(inner, {
      onKey: ticket.key,
      onUrl: ticketUrl(ticket),
      onState: ticket.state
    })
  )
}

function pinnedRank(repo) {
  const index = pinnedRepos.indexOf(shortRepo(repo))
  return index === -1 ? pinnedRepos.length : index
}

function renderRepo(markup, repo) {
  const earlier =
    repo.state === 'ok' && repo.more
      ? `Only the last ${repo.read} commits of ${repo.branch} were read; older ones are not shown.`
      : ''
  const filled = fill(markup, {
    repoName: repo.repo,
    repoUrl: webUrl(`https://github.com/${repo.repo}`),
    repoBranch: repo.branch ?? '',
    repoState: repo.state,
    repoPinned: pinnedRank(repo.repo) < pinnedRepos.length ? 'yes' : 'no',
    // The colour of the card's edge, and whether the card starts open: only
    // one whose main has work that is not ready does.
    repoHealth:
      repo.state !== 'ok'
        ? 'unknown'
        : repo.alert
          ? 'alert'
          : repo.elsewhere
            ? 'elsewhere'
            : 'clear',
    repoOpen: repo.alert ? 'open' : '',
    repoNote:
      repo.state === 'ok'
        ? repo.note
        : `Could not be read from GitHub: ${repo.reason}.`,
    repoElsewhere: repo.elsewhere ?? '',
    repoMore: earlier
  })
  return repeat(filled, 'commit', repo.shown, renderCommit)
}

function renderPage(template) {
  const generated = new Date().toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
  let page = fill(template, {
    count: countOf(tickets),
    total: tickets.length,
    heading,
    generated,
    testingCount: countOf(testingTickets),
    testingTotal: testingTickets.length,
    testingHeading,
    flaggedTotal: flagged.length,
    flaggedText,
    strayTotal: stray.length,
    strayText,
    heldTotal: warned.length,
    heldText,
    historyTotal: history.repos.length,
    versionTotal: openVersions.length,
    versionText,
    incompleteTotal: incomplete.length,
    incompleteText,
    suggestedTotal: ready.length + warned.length + attention.length,
    suggestedSummary,
    readyTotal: ready.length,
    warnedTotal: warned.length,
    attentionTotal: attention.length
  })

  const renderSuggested = (markup, ticket) =>
    fill(markup, {
      key: ticket.key,
      url: ticketUrl(ticket),
      summary: ticket.summary,
      ready: ticket.ready,
      readyStatus: ticket.readyStatus,
      readyIcon: ticket.readyIcon,
      note: ticket.note
    })
  page = repeat(page, 'ready', ready, renderSuggested)
  page = repeat(page, 'warned', warned, renderSuggested)
  page = repeat(page, 'attention', attention, renderSuggested)
  page = repeat(page, 'repo', history.repos, renderRepo)
  page = repeat(page, 'ticket', tickets, renderTicket)
  return repeat(page, 'testing-ticket', testingTickets, renderTestingTicket)
}

function openInBrowser(file) {
  const [command, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', file]]
      : process.platform === 'darwin'
        ? ['open', [file]]
        : ['xdg-open', [file]]

  const child = spawn(command, args, { stdio: 'ignore', detached: true })
  child.on('error', () => {
    console.log(
      'release-flight-check: could not open the page, open the file above yourself'
    )
  })
  child.unref()
}
