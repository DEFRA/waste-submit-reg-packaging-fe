#!/usr/bin/env node
// Installs the release flight check as a personal Claude Code skill, so that
// it can be run from any Claude Code session with /release-flight-check.
//
//   npm run release-check:install-skill
//   npm run release-check:install-skill -- --name packaging-release-check
//   npm run release-check:install-skill -- --force
//   npm run release-check:install-skill -- --uninstall
//
// It copies skills/release-flight-check/SKILL.md to
// ~/.claude/skills/<name>/SKILL.md. The copy runs the check with
// `npm --prefix <this repo>`, so it works whatever folder Claude was started
// in. The scripts themselves stay in this repo: keep the repo checked out, and
// run this again after moving it or after SKILL.md changes.
//
// Options:
//   --name <name>  install under another name (the name is also the / command)
//   --force        replace a skill of the same name that this script did not
//                  install
//   --uninstall    remove the installed skill
//
// The skills folder is ~/.claude/skills. Set CLAUDE_SKILLS_DIR to use another
// folder, or CLAUDE_CONFIG_DIR if your Claude settings are not in ~/.claude.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const source = path.join(repoRoot, 'skills', 'release-flight-check', 'SKILL.md')
const defaultName = 'release-flight-check'
const markerName = '.installed-from'
const runCommand = 'npm run release-check'

function fail(message) {
  console.error(message)
  process.exit(1)
}

function readOptions(args) {
  const options = { name: defaultName, force: false, uninstall: false }

  for (let index = 0; index < args.length; index++) {
    const arg = args[index]

    if (arg === '--force') {
      options.force = true
    } else if (arg === '--uninstall') {
      options.uninstall = true
    } else if (arg === '--name') {
      options.name = args[++index] ?? ''
    } else {
      fail(`Unknown option: ${arg}`)
    }
  }

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(options.name)) {
    fail(
      '--name needs lower case letters, numbers and hyphens, e.g. packaging-release-check'
    )
  }

  return options
}

function skillsFolder() {
  if (process.env.CLAUDE_SKILLS_DIR) {
    return path.resolve(process.env.CLAUDE_SKILLS_DIR)
  }

  const configFolder =
    process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude')

  return path.join(configFolder, 'skills')
}

// What is at the destination now: nothing, a skill this script installed, or
// something else (another skill, or a link to one).
function existing(destination) {
  const stats = fs.lstatSync(destination, { throwIfNoEntry: false })

  if (!stats) {
    return { kind: 'nothing' }
  }

  if (stats.isSymbolicLink()) {
    return { kind: 'other', link: fs.readlinkSync(destination) }
  }

  const ours =
    stats.isDirectory() && fs.existsSync(path.join(destination, markerName))

  return { kind: ours ? 'ours' : 'other' }
}

function remove(destination, found) {
  if (found.link) {
    // Remove the link only, never the folder it points to.
    fs.rmSync(destination, { force: true })
  } else {
    fs.rmSync(destination, { recursive: true, force: true })
  }
}

function describe(found) {
  return found.link ? `a link to ${found.link}` : 'a different skill'
}

// The repo's SKILL.md with the name changed if asked for, the run command
// pointed at this repo, and a note saying where the repo is.
function installedSkill(name) {
  const repo = repoRoot.replaceAll('\\', '/')
  const text = fs.readFileSync(source, 'utf8').replaceAll('\r\n', '\n')
  const frontmatter = /^---\n[\s\S]*?\n---\n/.exec(text)?.[0]

  if (!frontmatter || !/^name: .*$/m.test(frontmatter)) {
    fail(`${source} does not start with frontmatter that has a name`)
  }

  if (!text.includes(runCommand)) {
    fail(`${source} no longer runs the check with "${runCommand}"`)
  }

  const note = [
    '',
    '> **Installed copy.** The scripts this skill runs are in the repo at',
    `> \`${repo}\`.`,
    '> Every command below already points there, so it can be run from any',
    '> folder. Other paths in this file (`scripts/…`, `.cache/…`, `.env`) are',
    '> relative to that repo.',
    ''
  ].join('\n')

  return (
    frontmatter.replace(/^name: .*$/m, `name: ${name}`) +
    note +
    text
      .slice(frontmatter.length)
      .replaceAll(runCommand, `npm --prefix "${repo}" run release-check`)
  )
}

const options = readOptions(process.argv.slice(2))
const destination = path.join(skillsFolder(), options.name)
const found = existing(destination)

if (options.uninstall) {
  if (found.kind === 'nothing') {
    console.log(`Nothing to remove: ${destination} does not exist.`)
  } else if (found.kind === 'other' && !options.force) {
    fail(
      `${destination} is ${describe(found)} that this script did not install. Left alone.`
    )
  } else {
    remove(destination, found)
    console.log(`Removed ${destination}`)
  }

  process.exit(0)
}

if (found.kind === 'other' && !options.force) {
  fail(
    [
      `${destination} already exists and is ${describe(found)}.`,
      'Nothing was changed. Either install this one under another name:',
      '  npm run release-check:install-skill -- --name packaging-release-check',
      'or replace the existing one:',
      '  npm run release-check:install-skill -- --force'
    ].join('\n')
  )
}

const skill = installedSkill(options.name)

if (found.kind !== 'nothing') {
  remove(destination, found)
}

fs.mkdirSync(destination, { recursive: true })
fs.writeFileSync(path.join(destination, 'SKILL.md'), skill)
fs.writeFileSync(path.join(destination, markerName), `${repoRoot}\n`)

console.log(`Installed the skill in ${destination}`)
console.log(`It runs the scripts in ${repoRoot}`)
console.log(
  `Start a new Claude Code session, then type /${options.name} or ask it to check the release.`
)
