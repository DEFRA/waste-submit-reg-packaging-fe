/**
 * The data collection periods a producer can report packaging data for.
 *
 * Hard coded for the first thin slice of the journey, which only offers 2026 H1 to a large
 * producer making an initial submission. Later these will come from the backend.
 */
export const dataCollectionPeriods = [
  {
    id: '2026-H1',
    year: 2026,
    deadline: '2026-10-01',
    organisationSize: 'large',
    submissionType: 'initial'
  }
]

/**
 * @param {string} [id] - for example `2026-H1`
 * @returns {(typeof dataCollectionPeriods)[number] | undefined}
 */
export function findDataCollectionPeriod(id) {
  return dataCollectionPeriods.find((period) => period.id === id)
}
