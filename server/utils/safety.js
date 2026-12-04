const { createHash } = require('node:crypto')
const { DAY_MS, getExpiryInfo } = require('./expiry')
const { recallMatches } = require('./recalls')

const POLICY_VERSION = '1'
const REVIEW_VALIDITY_MS = 7 * DAY_MS
const identityFields = ['name', 'genericName', 'strength', 'form', 'manufacturer', 'batchNumber']
const labels = {
  name: 'Medicine name', genericName: 'Generic name', strength: 'Strength',
  form: 'Medicine form', manufacturer: 'Manufacturer', batchNumber: 'Batch number',
}
const forms = ['Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical', 'Other']

function normalized(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : ''
}

function medicineFingerprint(medicine) {
  const expiry = medicine.expiryDate == null ? NaN : new Date(medicine.expiryDate).getTime()
  return createHash('sha256').update(JSON.stringify([
    ...identityFields.map((field) => normalized(medicine[field])),
    Number.isFinite(expiry) ? new Date(expiry).toISOString().slice(0, 10) : null,
    medicine.packagingCondition,
  ])).digest('hex')
}

function evaluateSafety(medicine, {
  quantity, unusedConfirmed, donorActive = true,
  stage = 'inventory', now = new Date(), recalls,
} = {}) {
  if (stage === 'inventory' && quantity === undefined) quantity = medicine.quantity
  const blockers = []
  const reviews = []
  const warnings = [{
    code: 'MANUAL_VERIFICATION',
    message: 'The local recall registry is checked alongside manual administrator verification. No live regulatory feed or medical suitability certification is provided.',
  }]
  const block = (code, message) => blockers.push({ code, message })
  const review = (code, message) => reviews.push({ code, message })
  const matchedRecalls = Array.isArray(recalls) ? recallMatches(medicine, recalls) : []
  if (!Array.isArray(recalls)) review('RECALL_REGISTRY_UNCHECKED', 'The recall registry has not been checked. Refresh the assessment before donation.')
  for (const recall of matchedRecalls) {
    if (recall.match === 'Affected') {
      block(`RECALL_${recall._id}`, `Active recall ${recall.reference} (${recall.severity}) affects this medicine and batch. Do not donate; follow the source notice.`)
    } else {
      review(`RECALL_POTENTIAL_${recall._id}`, `Possible match to active recall ${recall.reference}. Verify missing label details; donation is on hold.`)
    }
  }

  if (medicine.availableForDonation !== true) block('NOT_OFFERED', 'This medicine is not marked for donation.')
  if (!donorActive) block('DONOR_UNAVAILABLE', 'An active donor account is required.')
  if (['Open', 'Damaged'].includes(medicine.packagingCondition)) {
    block('UNSAFE_PACKAGING', 'Only sealed packaging can be donated.')
  } else if (medicine.packagingCondition !== 'Sealed') {
    review('PACKAGING_UNKNOWN', 'Verify the packaging condition.')
  }
  if (!Number.isSafeInteger(medicine.quantity) || medicine.quantity < 0) {
    block('INVALID_STOCK', 'Inventory stock must be a non-negative whole number.')
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    block('INVALID_QUANTITY', 'Donation quantity must be a positive whole number.')
  } else if (quantity > medicine.quantity) {
    block('INSUFFICIENT_STOCK', 'Donation quantity exceeds inventory stock.')
  }
  if (stage !== 'inventory' && unusedConfirmed !== true) {
    block('UNUSED_UNCONFIRMED', 'Confirm that the listed units are unused and sealed.')
  }
  const expiry = medicine.expiryDate == null ? NaN : new Date(medicine.expiryDate).getTime()
  if (!Number.isFinite(expiry)) {
    review('EXPIRY_UNVERIFIED', 'Provide a valid expiry date from the original label.')
  } else {
    const { daysUntilExpiry } = getExpiryInfo(medicine, now)
    if (daysUntilExpiry <= 0) block('EXPIRY_NOT_FUTURE', 'Expiry must be after today (UTC).')
    else if (daysUntilExpiry <= 30) warnings.push({
      code: 'NEAR_EXPIRY', message: `Only ${daysUntilExpiry} day(s) remain. Recheck expiry before any transfer.`,
    })
  }
  for (const field of identityFields) {
    const value = normalized(medicine[field])
    if (!value) {
      review(`MISSING_${field.toUpperCase()}`, `${labels[field]} is required for donation. Correct the inventory record.`)
    } else if (value.length > 200 || !/[\p{L}\p{N}]/u.test(value) ||
        /^(?:unknown|n\/?a|none|not (?:known|provided)|tbd|\?+)$/i.test(value)) {
      review(`INVALID_${field.toUpperCase()}`, `${labels[field]} must contain verifiable label information, not a placeholder.`)
    }
  }
  if (medicine.form && (!forms.includes(medicine.form) || medicine.form === 'Other')) {
    review('FORM_REVIEW', 'This medicine form requires a supported classification before donation.')
  }

  const verification = medicine.safetyReview
  const reviewedAt = verification?.reviewedAt ? new Date(verification.reviewedAt).getTime() : NaN
  const currentReview = verification?.policyVersion === POLICY_VERSION &&
    Boolean(verification.reviewedBy) && typeof verification.evidence === 'string' &&
    verification.evidence.trim().length >= 20 &&
    verification.fingerprint === medicineFingerprint(medicine) &&
    Number.isFinite(reviewedAt) && reviewedAt <= now.getTime() &&
    now.getTime() - reviewedAt < REVIEW_VALIDITY_MS
  for (const [field, label, code] of [
    ['recall', 'Recall', 'RECALLED'], ['restriction', 'Restriction', 'RESTRICTED'],
  ]) {
    // A known hazard remains blocked even when a review expires or label details change.
    if (verification?.[field] === 'Blocked') {
      block(code, `${label} check identified a safety block. An administrator must resolve it before donation.`)
    } else if (!currentReview || verification?.[field] !== 'Clear') {
      review(`${field.toUpperCase()}_REVIEW`, `${label} verification is missing, outdated, or unresolved. An administrator must check current sources for this exact medicine and batch.`)
    }
  }
  const outcome = blockers.length ? 'Ineligible' : reviews.length ? 'ReviewRequired' : 'Eligible'
  return {
    outcome, eligible: outcome === 'Eligible', policyVersion: POLICY_VERSION,
    checkedAt: now.toISOString(), stage, blockers, reviews, warnings, recalls: matchedRecalls,
    reasons: [...blockers, ...reviews].map((reason) => reason.message),
    reviewValidUntil: currentReview ? new Date(reviewedAt + REVIEW_VALIDITY_MS).toISOString() : null,
  }
}

function assertSafety(medicine, options) {
  const safety = evaluateSafety(medicine, options)
  if (!safety.eligible) {
    const error = new Error(`${safety.outcome === 'ReviewRequired' ? 'Review required. ' : ''}${safety.reasons.join(' ')}`)
    error.status = 400
    throw error
  }
  return safety
}

module.exports = { POLICY_VERSION, REVIEW_VALIDITY_MS, medicineFingerprint, evaluateSafety, assertSafety }
