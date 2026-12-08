const { DAY_MS, getExpiryInfo, startOfDay } = require('./expiry')
const { evaluateSafety } = require('./safety')

function donationStartDate(now = new Date()) {
  return new Date(startOfDay(now).getTime() + DAY_MS)
}

function donationBlockers(medicine, quantity, now = new Date(), recalls) {
  return evaluateSafety(medicine, { quantity, now, recalls }).reasons
}

function getListingState(medicine, listing, donorActive, now = new Date(), recalls) {
  if (listing.status === 'Completed') return { status: 'Completed', reasons: ['All listed units were handed over.'], safety: evaluateSafety(medicine, {
    quantity: listing.quantity, unusedConfirmed: listing.unusedConfirmed, donorActive, stage: 'listing', now, recalls,
  }) }
  const safety = evaluateSafety(medicine, {
    quantity: listing.quantity, unusedConfirmed: listing.unusedConfirmed, donorActive, stage: 'listing', now, recalls,
  })
  if (listing.status === 'Cancelled') return { status: 'Cancelled', reasons: ['Cancelled by the donor.'], safety }
  const expired = medicine.expiryDate && Number.isFinite(new Date(medicine.expiryDate).getTime()) &&
    getExpiryInfo(medicine, now).status === 'Expired'
  const status = expired ? 'Expired' : safety.outcome === 'ReviewRequired' ? 'ReviewRequired'
    : safety.eligible ? 'Active' : 'Unavailable'
  return { status, reasons: safety.reasons, safety }
}

module.exports = { donationStartDate, donationBlockers, getListingState }
