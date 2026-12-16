// i18n-unused (npm run lint:i18n-keys): every key the code and the templates use is in the locale
// files. Together with eslint-plugin-i18n-json's identical-keys (eslint.config.js), which makes
// cy.json have exactly en.json's keys, that means every key is in both.
//
// Only literal keys are matched: translate(locale, 'a.b'), hasTranslation('a.b') and the templates'
// t(locale, "a.b"). A key built at run time (from a period id or an uploader code) is checked when
// it is used, with hasTranslation().
module.exports = {
  localesPath: 'src/server/locales',
  srcPath: 'src',
  srcExtensions: ['js', 'njk'],
  // The demo pages are design examples. Tests are read too (i18n-unused can't leave out files by
  // name): one that uses a key that doesn't exist on purpose passes the locale as a string,
  // translate('en', 'no.such.key'), which the matcher below doesn't read as a use.
  ignorePaths: ['src/server/routes/demo', 'src/client'],
  translationKeyMatcher:
    /(?:\btranslate\(\s*\w+\s*,\s*|\bhasTranslation\(\s*|\bt\(\s*locale\s*,\s*)['"][^'"$`]+['"]/g,
  missedTranslationParser: /['"]([^'"]+)['"]$/,
  failOnMissed: true
}
