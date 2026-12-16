// npm run lint:i18n-templates: no template shows text of its own. Text comes from src/server/locales,
// through t(locale, "key"), so it can be shown in Welsh. See the README, "Welsh / English".
//
// ESLint (eslint-plugin-i18next) checks the JavaScript the same way, and i18n-unused checks that
// every key is in the locale files. No published tool checks Nunjucks templates, hence this script.
//
// It reports, as file:line:
// - text in the markup: text between tags, in alt, title, aria-label and placeholder, and a button's
//   value
// - a static string given to a component as text: a param named text, html, label, hint, legend,
//   caption, heading, message or title, or ending in Text, Html, Label, Title… (`html` is read as
//   markup), and a default("…") or {% set %} for a variable named like one
// - any other static string output, {{ "…" }}, set, {% set x = "…" %}, or given to a macro, function
//   or filter by position, myMacro("…") or x | replace("a", "…"), unless it looks technical (no
//   spaces and not starting with a capital, such as a class name), as in eslint.config.js
// - a GOV.UK component called without the param that replaces its built-in English text, such as
//   govukBreadcrumbs without labelText (the component would say "Breadcrumb" on a Welsh page)
//
// Usage: node scripts/lint-i18n-templates.js [file.njk ...]   (no arguments: every template)
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { load } from 'cheerio'
import nunjucks from 'nunjucks'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const templatesPath = path.join(root, 'src/server')
// The demo pages are design examples, not part of the service.
const IGNORED = [path.join(templatesPath, 'routes/demo')]
// Words that are the same in every language: the GOV.UK brand.
const ALLOWED_WORDS = ['GOV.UK']
const TEXT_ATTRIBUTES = ['alt', 'title', 'aria-label', 'placeholder']
// An input that is a button shows its value.
const BUTTON_INPUT =
  'input[type="submit" i], input[type="button" i], input[type="reset" i]'
const TEXT_PARAM =
  /^(text|html|label|hint|legend|caption|heading|message|title|pageTitle)$|(Text|Html|Label|Title|Heading|Caption|Message|Hint|Legend)$/
// GOV.UK Frontend components whose templates have English defaults (govuk-frontend 6.6), and the
// params that replace them, which a call must pass from the locale files.
// - `a|b`: either param
// - `a.b`: when the call gives `a` (an object), it must have `b`. Without `a`, nothing shows.
// - `a?b`: when the call gives `a` (and not as false), it must have `b`.
// Not listed: pagination, password input and exit this page, which have more English and aren't
// used here, and the file upload's multipleFilesChosenText, which only a `multiple` input shows.
const ERROR_MESSAGE = 'errorMessage.visuallyHiddenText' // govukErrorMessage's "Error"
const COMPONENT_TEXT_PARAMS = {
  govukBackLink: ['text|html'],
  govukBreadcrumbs: ['labelText'],
  govukCookieBanner: ['ariaLabel'],
  govukFooter: ['meta.visuallyHiddenTitle', 'contentLicence', 'copyright'],
  govukLanguageNavigation: ['ariaLabel'],
  govukNotificationBanner: ['titleText|titleHtml'],
  govukServiceNavigation: ['menuButtonText', 'ariaLabel'],
  govukWarningText: ['iconFallbackText'],
  govukErrorMessage: ['visuallyHiddenText'],
  govukCharacterCount: [ERROR_MESSAGE],
  govukCheckboxes: [ERROR_MESSAGE],
  govukDateInput: [ERROR_MESSAGE],
  // `javascript: true` puts a button and a drop zone in place of the input, with text of their own.
  govukFileUpload: [
    ERROR_MESSAGE,
    'javascript?chooseFilesButtonText',
    'javascript?dropInstructionText',
    'javascript?noFileChosenText',
    'javascript?enteredDropZoneText',
    'javascript?leftDropZoneText'
  ],
  govukInput: [ERROR_MESSAGE],
  govukRadios: [ERROR_MESSAGE],
  govukSelect: [ERROR_MESSAGE],
  govukTextarea: [ERROR_MESSAGE]
}
// Filter arguments that are formats, not text, by position after the filter's target.
const FORMAT_ARGS = { formatDate: [0] }
// Strings that are code, not text: no spaces and not starting with a capital (as in eslint.config.js).
const TECHNICAL = /^[^A-Z\s]\S*$/
// Stands in for anything Nunjucks outputs, so `{{ name }}` between tags isn't text.
const PLACEHOLDER = '\uE000'

function templateFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(dir, entry.name)
    if (IGNORED.includes(entryPath)) {
      return []
    }
    if (entry.isDirectory()) {
      return templateFiles(entryPath)
    }
    return entry.name.endsWith('.njk') ? [entryPath] : []
  })
}

/**
 * The text a user would read, on one line with "…" for what Nunjucks outputs, or '' when there is
 * none (only placeholders, punctuation or brands).
 */
function readableText(text) {
  const words = ALLOWED_WORDS.reduce(
    (remaining, word) => remaining.replaceAll(word, ' '),
    text.replaceAll(PLACEHOLDER, ' ')
  )

  return /\p{L}/u.test(words)
    ? text
        .replaceAll(/\s+/g, ' ')
        .replaceAll(PLACEHOLDER, '…')
        .replace(/^[\s…]+|[\s…]+$/g, '')
    : ''
}

/** Where in some markup the text starting at an offset begins: past spaces and placeholders. */
function firstTextAt(markup, offset) {
  const skipped = markup.slice(offset).search(/[^\s\uE000]/)

  return skipped === -1 ? offset : offset + skipped
}

/** Where an element's attribute is in the markup, or the element's start if it can't be found. */
function attributeAt(markup, element, attribute) {
  const tag = markup.slice(element.startIndex, element.endIndex + 1)
  const at = tag.search(new RegExp(`\\s${attribute}\\s*=`, 'i'))

  return element.startIndex + (at === -1 ? 0 : at + 1)
}

/**
 * The text in some markup, as [offset in the markup, text] pairs. Script and style are code, not
 * text.
 */
function textInMarkup(markup) {
  // htmlparser2 (not cheerio's default, parse5) gives each node its offsets, for the line number.
  const $ = load(
    markup,
    {
      xml: {
        xmlMode: false,
        withStartIndices: true,
        withEndIndices: true,
        decodeEntities: true
      }
    },
    false
  )
  const found = []

  $('*')
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type !== 'text' || $(node).parents('script, style').length) {
        return
      }
      found.push([firstTextAt(markup, node.startIndex), node.data])
    })
  $('*').each((_, element) => {
    const attributes = $(element).is(BUTTON_INPUT)
      ? [...TEXT_ATTRIBUTES, 'value']
      : TEXT_ATTRIBUTES
    for (const attribute of attributes) {
      const value = $(element).attr(attribute)
      if (value !== undefined) {
        found.push([attributeAt(markup, element, attribute), value])
      }
    }
  })

  return found
    .map(([offset, text]) => [offset, readableText(text)])
    .filter(([, text]) => text)
}

/** Problems in the template's markup: Nunjucks code is replaced by a placeholder first. */
function markupProblems(source) {
  const tokens = nunjucks.lexer.lex(source)
  let markup = ''
  // [offset in the markup, line in the template, the markup], for each piece of markup
  const pieces = []
  let token

  while ((token = tokens.nextToken())) {
    if (token.type === nunjucks.lexer.TOKEN_DATA) {
      pieces.push([markup.length, token.lineno + 1, token.value])
      markup += token.value
    } else if (!markup.endsWith(PLACEHOLDER)) {
      markup += PLACEHOLDER
    }
  }

  // The template line of an offset in the markup: the piece's first line, plus the line breaks in
  // the piece before the offset.
  const lineAt = (offset) => {
    const [start, line, value] = pieces.findLast(([at]) => at <= offset) ?? [
      0,
      1,
      ''
    ]
    return line + (value.slice(0, offset - start).match(/\n/g) ?? []).length
  }

  return textInMarkup(markup).map(([offset, text]) => ({
    line: lineAt(offset),
    message: `Text in the markup: "${text}". Use {{ t(locale, "key") }}`
  }))
}

/** The strings in an expression joined, with a placeholder for anything else (variables, calls). */
function literalText(node) {
  if (node instanceof nunjucks.nodes.Literal) {
    return typeof node.value === 'string' ? node.value : PLACEHOLDER
  }
  // "a" + "b", "a" ~ "b", and x or "b" / x and "b", whose strings can each be output
  if (
    node instanceof nunjucks.nodes.Add ||
    node instanceof nunjucks.nodes.Concat ||
    node instanceof nunjucks.nodes.Or ||
    node instanceof nunjucks.nodes.And
  ) {
    return literalText(node.left) + literalText(node.right)
  }
  // "…" | upper: the text is the filter's target.
  if (node instanceof nunjucks.nodes.Filter) {
    return literalText(node.args.children[0])
  }
  if (node instanceof nunjucks.nodes.InlineIf) {
    return [node.body, node.else_]
      .filter(Boolean)
      .map(literalText)
      .join(PLACEHOLDER)
  }
  // ("…" ~ name): brackets
  if (node instanceof nunjucks.nodes.Group && node.children.length === 1) {
    return literalText(node.children[0])
  }
  return PLACEHOLDER
}

function nameOf(node) {
  return node instanceof nunjucks.nodes.Literal ||
    node instanceof nunjucks.nodes.Symbol
    ? String(node.value)
    : ''
}

/**
 * The static text in an expression, as problems. Not strict: a string that looks technical (a class
 * name) is allowed, as is in eslint.config.js.
 */
function staticTextProblems(name, valueNode, lineno, { strict = true } = {}) {
  const joined = literalText(valueNode)
  const pieces = joined.split(PLACEHOLDER).map((piece) => piece.trim())
  if (!strict && pieces.every((piece) => !piece || TECHNICAL.test(piece))) {
    return []
  }
  const texts = /html$/i.test(name)
    ? textInMarkup(joined).map(([, text]) => text)
    : [readableText(joined)].filter(Boolean)

  return texts.map((text) => ({
    line: lineno + 1,
    message: `Static text${name ? ` for ${name}` : ''}: "${text}". Use t(locale, "key")`
  }))
}

/** What each kind of node can hold that a page shows. */
const NODE_CHECKS = [
  // a component's text, { text: "…" }, or a text attribute, attributes: { "aria-label": "…" }
  (node) =>
    node instanceof nunjucks.nodes.Pair &&
    (TEXT_PARAM.test(nameOf(node.key)) ||
      TEXT_ATTRIBUTES.includes(nameOf(node.key)))
      ? staticTextProblems(nameOf(node.key), node.value, node.lineno)
      : [],
  // {{ "…" }}: a string output as it is, or through filters
  (node) =>
    node instanceof nunjucks.nodes.Output
      ? node.children
          .filter((child) => !(child instanceof nunjucks.nodes.TemplateData))
          .flatMap((child) =>
            staticTextProblems('', child, child.lineno, { strict: false })
          )
      : [],
  // {% set name = "…" %}
  (node) =>
    node instanceof nunjucks.nodes.Set && node.value
      ? staticTextProblems(
          node.targets.map(nameOf).join(', '),
          node.value,
          node.lineno,
          {
            strict: node.targets.some((target) =>
              TEXT_PARAM.test(nameOf(target))
            )
          }
        )
      : [],
  // govukBreadcrumbs({ … }) without labelText: the component's English default would show
  (node) => {
    const required =
      node instanceof nunjucks.nodes.FunCall &&
      COMPONENT_TEXT_PARAMS[nameOf(node.name)]
    const [params] = node.args?.children ?? []
    if (!required || !(params instanceof nunjucks.nodes.Dict)) {
      return []
    }
    return required
      .filter((param) => isMissing(params, param))
      .map((param) => {
        // javascript?noFileChosenText: "with javascript but without noFileChosenText"
        const lacking = param.includes('?')
          ? 'with ' + param.replace('?', ' but without ')
          : 'without ' + param
        return {
          line: node.lineno + 1,
          message: `${nameOf(node.name)} ${lacking}: it would show the component's English. Pass t(locale, "key")`
        }
      })
  },
  // myMacro("…"), x | replace("a", "…"): strings given by position. t()'s are keys; a text
  // variable's default("…") is checked strictly below.
  (node) => {
    const name = nameOf(node.name ?? {})
    let args = []
    // A Filter is a kind of FunCall in Nunjucks, so it's checked first.
    if (node instanceof nunjucks.nodes.Filter) {
      const [target, ...rest] = node.args.children
      const strictDefault =
        name === 'default' && TEXT_PARAM.test(nameOf(target))
      args = strictDefault
        ? []
        : rest.filter((_, index) => !FORMAT_ARGS[name]?.includes(index))
    } else if (node instanceof nunjucks.nodes.FunCall && name !== 't') {
      args = node.args.children
    }
    return args
      .filter(
        (arg) =>
          arg instanceof nunjucks.nodes.Literal && typeof arg.value === 'string'
      )
      .flatMap((arg) =>
        staticTextProblems('', arg, arg.lineno, { strict: false })
      )
  },
  // ["…", "…"]: a list, such as one a for loop shows. Strings that look technical are allowed.
  (node) =>
    node instanceof nunjucks.nodes.Array
      ? node.children
          .filter(
            (item) =>
              item instanceof nunjucks.nodes.Literal &&
              typeof item.value === 'string'
          )
          .flatMap((item) =>
            staticTextProblems('', item, item.lineno, { strict: false })
          )
      : [],
  // name | default("…")
  (node) => {
    if (
      !(node instanceof nunjucks.nodes.Filter) ||
      nameOf(node.name) !== 'default'
    ) {
      return []
    }
    const [target, fallback] = node.args.children
    return fallback && TEXT_PARAM.test(nameOf(target))
      ? staticTextProblems(nameOf(target), fallback, node.lineno)
      : []
  }
]

/** The objects an expression can give: `{ … }`, or either side of `{ … } if x else { … }`. */
function dictsOf(node) {
  if (node instanceof nunjucks.nodes.Dict) {
    return [node]
  }
  if (node instanceof nunjucks.nodes.InlineIf) {
    return [node.body, node.else_].filter(Boolean).flatMap(dictsOf)
  }
  return []
}

/**
 * Whether a component's params lack a required one: `text|html`, `errorMessage.text`, or
 * `javascript?noFileChosenText`.
 */
function isMissing(params, required) {
  const [condition, wanted] = required.includes('?')
    ? required.split('?')
    : [null, required]
  if (condition) {
    const given = params.children.find((pair) => nameOf(pair.key) === condition)
    const off =
      !given ||
      (given.value instanceof nunjucks.nodes.Literal && !given.value.value)
    return !off && isMissing(params, wanted)
  }
  const [first, ...rest] = required.split('.')
  const pairs = params.children.filter((pair) =>
    first.split('|').includes(nameOf(pair.key))
  )
  if (!rest.length) {
    return pairs.length === 0
  }
  // Nested: only when the param is given, each object it can be must have the rest.
  return pairs
    .flatMap((pair) => dictsOf(pair.value))
    .some((dict) => isMissing(dict, rest.join('.')))
}

/** Every node in a template, depth first. */
function nodesOf(node) {
  const children = [
    ...(node.fields ?? []).map((field) => node[field]),
    ...(node.children ?? [])
  ].filter((child) => child instanceof nunjucks.nodes.Node)

  return [node, ...children.flatMap(nodesOf)]
}

/** Problems in what the template outputs, sets and gives components: static strings as text. */
function paramProblems(source) {
  return nodesOf(nunjucks.parser.parse(source)).flatMap((node) =>
    NODE_CHECKS.flatMap((checkNode) => checkNode(node))
  )
}

const files =
  process.argv.length > 2
    ? process.argv.slice(2).map((file) => path.resolve(file))
    : templateFiles(templatesPath)
let count = 0

for (const file of files) {
  const source = readFileSync(file, 'utf-8')
  const problems = [...markupProblems(source), ...paramProblems(source)].sort(
    (a, b) => a.line - b.line
  )

  for (const { line, message } of problems) {
    console.log(`${path.relative(root, file)}:${line}  ${message}`)
  }
  count += problems.length
}

if (count) {
  console.log(
    `\n${count} problem${count === 1 ? '' : 's'}: text a page shows goes in src/server/locales (en.json and cy.json).`
  )
  process.exitCode = 1
} else {
  console.log(`No static text in ${files.length} templates.`)
}
