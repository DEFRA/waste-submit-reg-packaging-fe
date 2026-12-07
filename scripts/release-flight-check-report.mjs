// Reports the tickets found by scripts/release-flight-check.sh: prints them as
// tables and, when asked, writes an HTML page and opens it in the browser.
//
//   node scripts/release-flight-check-report.mjs <heading> <open: yes|no> \
//     [site url] [testing heading]
//
// Everything arrives on stdin, one JSON object per line:
//   - a ticket waiting to be released, until the line {"group":"testing"};
//   - after that line, a ticket still being tested;
//   - a line with a ticketId is a pull request or branch linked to that ticket,
//     or says that the ticket's development work is unknown.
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
  ['Assignee', 'assignee'],
  ['PR status', 'mergeText'],
  ['Summary', 'summary']
]
const testingColumns = [
  ['Key', 'key'],
  ['Type', 'type'],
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

const grouped = { release: [], testing: [] }
let group = 'release'
for (const record of records) {
  if (record.group) group = record.group
  else if (!record.ticketId) grouped[group].push(record)
}

const tickets = grouped.release.map((ticket) => withPullRequests(ticket))
const testingTickets = grouped.testing.map((ticket) => withBranches(ticket))

// Tickets still being tested whose work is already in main.
const flagged = testingTickets.filter((ticket) => ticket.mainState === 'merged')
const flaggedText = flagged.length
  ? `${countOf(flagged)} still in testing already ${flagged.length === 1 ? 'has' : 'have'} work merged into main: ${flagged.map((ticket) => ticket.key).join(', ')}`
  : ''

// What the next fix version should include: the tickets waiting to be released
// that have passed the checks (every pull request merged), plus the flagged
// tickets, whose work is in main and so will go out too although they are not
// ready. Tickets waiting to be released that have not passed are left out.
const passed = tickets.filter((ticket) => ticket.mergeState === 'all')
const leftOut = tickets.filter((ticket) => ticket.mergeState !== 'all')
const notReady = flagged.filter(
  (ticket) => !passed.some((ready) => ready.key === ticket.key)
)
const suggested = [
  ...passed.map((ticket) => ({
    ...ticket,
    ready: 'yes',
    readyStatus: 'Ready',
    note:
      `${ticket.mergeCount} pull requests merged` +
      (ticket.fixVersions === '-' ? '' : ` · now in ${ticket.fixVersions}`)
  })),
  ...notReady.map((ticket) => ({
    ...ticket,
    ready: 'no',
    readyStatus: 'Not ready',
    note: `Still being tested, but ${ticket.mainCount} branches are already merged into main`
  }))
]
const keysOf = (list) => list.map((ticket) => ticket.key).join(', ')
const suggestedSummary = suggested.length
  ? `${countOf(passed)} passed the checks (all pull requests merged)` +
    (notReady.length
      ? `, and ${countOf(notReady)} not yet ready but already in main`
      : '')
  : ''
const leftOutText = leftOut
  .map((ticket) => `${ticket.key} (${ticket.mergeText})`)
  .join(', ')

printTable(tickets, releaseColumns, heading)
console.log('')
printTable(testingTickets, testingColumns, testingHeading)
if (flaggedText) console.log(`\nrelease-flight-check: WARNING: ${flaggedText}`)

console.log('\nrelease-flight-check: suggested for the next fix version')
console.log(`  Ready (all pull requests merged): ${keysOf(passed) || 'none'}`)
if (notReady.length) {
  console.log(
    `  NOT ready (still being tested, already in main): ${keysOf(notReady)}`
  )
}
if (leftOut.length) console.log(`  Left out: ${leftOutText}`)

if (openPage === 'yes') {
  mkdirSync(join(pageFile, '..'), { recursive: true })
  writeFileSync(pageFile, renderPage(readFileSync(templateFile, 'utf8')))
  console.log(`\nrelease-flight-check: opening ${pageFile}`)
  openInBrowser(pageFile)
}

function countOf(list) {
  return `${list.length} ${list.length === 1 ? 'ticket' : 'tickets'}`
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
    mergeCount,
    mergeText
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

  return {
    ...ticket,
    branches,
    mainState,
    mainStatus,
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

function renderPullRequest(markup, pr) {
  return fill(markup, {
    prUrl: webUrl(pr.url),
    prRepo: shortRepo(pr.repo),
    prNumber: pr.number,
    prTitle: pr.title,
    prStatus: pr.status.toLowerCase(),
    prState: pr.status.toLowerCase().replace(/[^a-z]/g, '')
  })
}

function renderTicket(markup, ticket) {
  return repeat(
    fill(markup, { ...ticket, url: ticketUrl(ticket) }),
    'pr',
    ticket.pullRequests,
    renderPullRequest
  )
}

function renderBranch(markup, branch) {
  return fill(markup, {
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
    fill(markup, { ...ticket, url: ticketUrl(ticket) }),
    'branch',
    ticket.branches,
    renderBranch
  )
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
    suggestedTotal: suggested.length,
    suggestedSummary,
    leftOutTotal: leftOut.length,
    leftOutText
  })

  page = repeat(page, 'suggested', suggested, (markup, ticket) =>
    fill(markup, {
      key: ticket.key,
      url: ticketUrl(ticket),
      summary: ticket.summary,
      ready: ticket.ready,
      readyStatus: ticket.readyStatus,
      note: ticket.note
    })
  )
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
