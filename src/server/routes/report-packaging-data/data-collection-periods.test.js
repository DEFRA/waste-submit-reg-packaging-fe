import { readFileSync } from 'node:fs'

import { dataCollectionPeriods } from './data-collection-periods.js'

const locales = ['en', 'cy'].map((locale) => [
  locale,
  JSON.parse(
    readFileSync(new URL(`../../locales/${locale}.json`, import.meta.url))
  )
])

// The period list builds these keys from each period's id, so a search for the key won't find them.
describe.each(dataCollectionPeriods.map(({ id }) => id))(
  'data collection period %s',
  (id) => {
    test.each(locales)('Should have its text in %s.json', (_, dictionary) => {
      expect(dictionary.reportPackagingData.periods[id]).toEqual(
        expect.any(String)
      )
      expect(dictionary.reportPackagingData.periodList.months[id]).toEqual(
        expect.any(String)
      )
    })
  }
)
