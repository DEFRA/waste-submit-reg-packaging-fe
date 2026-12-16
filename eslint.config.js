import path from 'node:path'

import i18nJson from 'eslint-plugin-i18n-json'
import i18next from 'eslint-plugin-i18next'
import neostandard from 'neostandard'

/**
 * Welsh: text a page shows comes from src/server/locales, never from the code. See the README,
 * "Welsh / English". scripts/lint-i18n-templates.js checks the templates the same way, and
 * i18n-unused (i18n-unused.config.cjs) checks that each key the code uses is in the locale files.
 */
// Properties whose value a page shows as text.
const TEXT_PROPERTIES =
  '/^(pageTitle|heading|caption|text|html|message|label|legend|hint|title|buttonText|backLinkText|titleText|headingText|descriptionText|errorMessage|errorSummaryTitle)$/'

// A response's JSON (h.response({ message: 'success' })) isn't page text.
const NOT_JSON =
  ':not(CallExpression[callee.property.name="response"] Property)'

const pageText = {
  // The code that builds pages. The demo pages are design examples, so not checked.
  files: [
    'src/server/routes/**/*.js',
    'src/server/common/helpers/errors.js',
    'src/server/common/helpers/i18n/**/*.js',
    'src/config/nunjucks/**/*.js'
  ],
  ignores: ['**/*.test.js', 'src/server/routes/demo/**'],
  plugins: { i18next },
  rules: {
    'i18next/no-literal-string': [
      'error',
      {
        mode: 'all',
        'should-validate-template': true,
        message:
          'Text for the page goes in src/server/locales: use translate()',
        // Technical strings: no spaces and not starting with a capital (keys, paths, names, ids).
        words: { exclude: ['^[^A-Z\\s]\\S*$'] },
        // Calls whose strings are never shown to the user.
        callees: {
          exclude: [
            '(?:.*\\.)?(logger|console)\\.\\w+',
            'Boom\\.\\w+',
            '(?:.*\\.)?(Error|ApiError|IdTokenError)',
            'config\\.get',
            'signInFailed',
            // A response header's name and value, such as Content-Disposition. [\s\S]: the call can
            // end a chain that spans lines (h.response(…).header(…)).
            '[\\s\\S]*\\.header'
          ]
        },
        'object-properties': { exclude: ['^(method|timeZone)$'] }
      }
    ],
    // no-literal-string always allows a string in an UPPER_CASE constant, including in an object,
    // an array or a template literal it holds.
    'no-restricted-syntax': [
      'error',
      {
        selector:
          'VariableDeclarator[id.name=/^[A-Z][A-Z0-9_]*$/] Literal[value=/[A-Za-z] /]',
        message:
          'Text for the page goes in src/server/locales, not a constant: use translate()'
      },
      {
        selector:
          'VariableDeclarator[id.name=/^[A-Z][A-Z0-9_]*$/] TemplateElement[value.raw=/[A-Za-z] /]',
        message:
          'Text for the page goes in src/server/locales, not a constant: use translate()'
      },
      // A property that is page text never holds a string of its own, not even one lower-case word,
      // which no-literal-string allows as it could be technical.
      {
        selector: `Property[key.name=${TEXT_PROPERTIES}]${NOT_JSON} > Literal[value=/[A-Za-z]/]`,
        message: 'Text for the page goes in src/server/locales: use translate()'
      },
      {
        selector: `Property[key.name=${TEXT_PROPERTIES}]${NOT_JSON} > TemplateLiteral > TemplateElement[value.raw=/[A-Za-z]/]`,
        message: 'Text for the page goes in src/server/locales: use translate()'
      }
    ]
  }
}

// cy.json has exactly the keys en.json has, so every key a page uses is in both.
const localeFiles = {
  files: ['src/server/locales/*.json'],
  plugins: { 'i18n-json': i18nJson },
  processor: i18nJson.processors['.json'],
  rules: {
    'i18n-json/valid-json': 'error',
    'i18n-json/identical-keys': [
      'error',
      {
        filePath: path.resolve(
          import.meta.dirname,
          'src/server/locales/en.json'
        )
      }
    ]
  }
}

export default [
  ...neostandard({
    env: ['node', 'vitest'],
    ignores: [...neostandard.resolveIgnoresFromGitignore()],
    noJsx: true,
    noStyle: true
  }),
  pageText,
  localeFiles
]
