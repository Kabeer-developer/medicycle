export function formatExpiryDate(value) {
  return new Date(value).toLocaleDateString(undefined, { timeZone: 'UTC' })
}
