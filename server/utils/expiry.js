const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(value) {
  if (value === null || value === undefined) throw new Error('Invalid expiry date')
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid expiry date')
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

function expiryRanges(now = new Date()) {
  const today = startOfDay(now)
  return {
    Expired: { $lt: today },
    Expiring: { $gte: today, $lt: new Date(today.getTime() + 31 * DAY_MS) },
    Available: { $gte: new Date(today.getTime() + 31 * DAY_MS) },
  }
}

function getExpiryInfo(medicine, now = new Date()) {
  const daysUntilExpiry = Math.round(
    (startOfDay(medicine.expiryDate) - startOfDay(now)) / DAY_MS
  )
  const status = daysUntilExpiry < 0 ? 'Expired'
    : daysUntilExpiry <= 30 ? 'Expiring' : 'Available'
  const reminderThreshold = daysUntilExpiry < 0 ? 0
    : daysUntilExpiry <= 7 ? 7
      : daysUntilExpiry <= 15 ? 15 : daysUntilExpiry <= 30 ? 30 : null
  let recommendation
  if (status === 'Expired') {
    recommendation = 'Do not use or donate. Ask a pharmacist about safe disposal.'
  } else if (medicine.quantity === 0) {
    recommendation = 'No units remain. Update the inventory if you obtain a new pack.'
  } else if (medicine.packagingCondition === 'Damaged') {
    recommendation = 'Packaging is damaged. Do not use or donate without a pharmacist checking it.'
  } else if (daysUntilExpiry === 0) {
    recommendation = 'The printed expiry date is today. Verify the label with a pharmacist; do not use after expiry.'
  } else if (status === 'Expiring') {
    recommendation = 'Review this pack soon. Follow prescribed directions; do not increase use to avoid waste. Check donation eligibility early if unused and sealed.'
  } else {
    recommendation = 'More than 30 days remain. Follow storage instructions and prescribed directions; expiry alone does not establish safety.'
  }
  return { status, daysUntilExpiry, reminderThreshold, recommendation }
}

module.exports = { DAY_MS, startOfDay, expiryRanges, getExpiryInfo }
