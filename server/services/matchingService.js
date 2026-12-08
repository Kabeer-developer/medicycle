const donations = require('./donationService')
const { getExpiryInfo } = require('../utils/expiry')
const { approximateCoordinates } = require('../utils/location')
const { interpretQuery } = require('./matchingQuery')
const { normalizedLabel, normalizedStrength } = require('../utils/matching')

const forms = ['Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical']

function fail(message) {
  const error = new Error(message)
  error.status = 400
  throw error
}

function requirements(data) {
  const allowed = ['medicineName', 'matchBy', 'strength', 'form', 'quantity', 'minimumDaysRemaining', 'preferNearExpiry', 'nearby']
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !allowed.includes(key))) fail('Unsupported matching fields.')
  for (const field of ['medicineName', 'strength']) {
    if (typeof data[field] !== 'string' || !data[field].trim() || data[field].trim().length > 200) {
      fail(`${field === 'medicineName' ? 'Medicine name' : 'Strength'} must be label text of at most 200 characters.`)
    }
  }
  if (!['Brand', 'Generic'].includes(data.matchBy)) fail('Choose brand or generic label matching.')
  if (!forms.includes(data.form)) fail('Choose a supported medicine form.')
  if (!Number.isSafeInteger(data.quantity) || data.quantity <= 0) fail('Requested units must be a positive whole number.')
  const minimumDaysRemaining = data.minimumDaysRemaining === undefined ? 1 : data.minimumDaysRemaining
  if (!Number.isSafeInteger(minimumDaysRemaining) || minimumDaysRemaining < 1 || minimumDaysRemaining > 3650) {
    fail('Minimum remaining shelf life must be from 1 to 3650 whole days.')
  }
  if (data.preferNearExpiry !== undefined && typeof data.preferNearExpiry !== 'boolean') {
    fail('Expiry priority must be true or false.')
  }
  let nearby = null
  if (data.nearby !== undefined && data.nearby !== null) {
    if (typeof data.nearby !== 'object' || Array.isArray(data.nearby) ||
        Object.keys(data.nearby).some((key) => !['latitude', 'longitude', 'radiusKm'].includes(key))) {
      fail('Unsupported nearby matching fields.')
    }
    const origin = approximateCoordinates(data.nearby.latitude, data.nearby.longitude)
    const { radiusKm } = data.nearby
    if (typeof radiusKm !== 'number' || !Number.isFinite(radiusKm) || radiusKm < 5 || radiusKm > 500) {
      fail('Search radius must be from 5 to 500 kilometres.')
    }
    nearby = { ...origin, radiusKm }
  }
  return {
    medicineName: data.medicineName.trim(), matchBy: data.matchBy, strength: data.strength.trim(),
    form: data.form, quantity: data.quantity, minimumDaysRemaining,
    preferNearExpiry: data.preferNearExpiry ?? false, nearby,
  }
}

function rankListing(listing, criteria, now) {
  if (listing.canManage || listing.status !== 'Active' || !listing.safety.eligible) return null
  const { medicine } = listing
  const label = criteria.matchBy === 'Brand' ? medicine.name : medicine.genericName
  if (!label || normalizedLabel(label) !== normalizedLabel(criteria.medicineName) ||
      normalizedStrength(medicine.strength) !== normalizedStrength(criteria.strength) ||
      medicine.form !== criteria.form || listing.availableQuantity < criteria.quantity) return null
  const { daysUntilExpiry } = getExpiryInfo(medicine, now)
  if (daysUntilExpiry < criteria.minimumDaysRemaining) return null

  const factors = []
  function factor(code, points, maximum, reason) {
    factors.push({ code, points: Math.round(points * 100) / 100, maximum, reason })
  }
  factor('identity', 40, 40, `Exact ${criteria.matchBy.toLowerCase()} label text matches your requirement.`)
  factor('strength', 15, 15, 'Strength text matches; only spacing and case are normalized. No unit conversions or equivalence are inferred.')
  factor('form', 10, 10, `Requested form matches: ${medicine.form}.`)
  factor('quantity', 15 * criteria.quantity / listing.availableQuantity, 15,
    `${listing.availableQuantity} unreserved unit(s) are available from ${listing.quantity} listed. Closer quantity fit ranks higher; nothing is reserved.`)
  const expiryRatio = criteria.preferNearExpiry
    ? 1 - Math.min((daysUntilExpiry - criteria.minimumDaysRemaining) / 90, 1)
    : Math.min(daysUntilExpiry / 90, 1)
  factor('expiry', 10 * expiryRatio, 10,
    `${daysUntilExpiry} day(s) remain, meeting your ${criteria.minimumDaysRemaining}-day minimum. ` +
    (criteria.preferNearExpiry
      ? 'You chose earlier-expiring eligible stock first; urgency is not advice to use a medicine.'
      : 'Longer remaining shelf life earns more points, capped at 90 days.'))
  factor('distance', criteria.nearby ? 10 * Math.max(0, 1 - listing.distanceKm / criteria.nearby.radiusKm) : 0,
    criteria.nearby ? 10 : 0, criteria.nearby
      ? `About ${listing.distanceKm} km between approximate areas. Nearer listings earn more points within your radius.`
      : 'No search area supplied. Distance is unknown and does not affect ranking.')
  factor('organization', 0, 0, listing.organization?.verified
    ? 'Verified organization badge recorded; verification does not add ranking points.'
    : 'No verified organization badge recorded; no ranking boost is inferred.')
  factor('reputation', 0, 0, 'Donor reliability history is not available. No trust score, completed donations, or reputation boost is inferred.')
  return {
    listing, daysUntilExpiry,
    score: Math.round(factors.reduce((total, item) => total + item.points, 0) * 100) / 100,
    maximumScore: factors.reduce((total, item) => total + item.maximum, 0),
    factors,
    trust: {
      accountStatus: 'Active',
      safetyReviewValidUntil: listing.safety.reviewValidUntil,
      unusedSealedConfirmed: listing.unusedConfirmed === true,
      organizationVerification: listing.organization?.verified ? 'Verified' : 'NotRecorded',
      reputation: 'NotAvailable',
      notice: 'Account activity and recorded listing checks are not identity, organization, medical suitability, or donor reliability certification.',
    },
  }
}

async function findMatches(viewerId, data) {
  const criteria = requirements(data)
  const listings = criteria.nearby
    ? await donations.browseNearbyDonations(viewerId, criteria.nearby)
    : await donations.browseDonations(viewerId)
  const now = new Date()
  const matches = listings.map((listing) => rankListing(listing, criteria, now)).filter(Boolean)
  matches.sort((a, b) => b.score - a.score ||
    (criteria.preferNearExpiry ? a.daysUntilExpiry - b.daysUntilExpiry : b.daysUntilExpiry - a.daysUntilExpiry) ||
    a.listing._id.localeCompare(b.listing._id))
  const { nearby, ...publicCriteria } = criteria
  return {
    generatedAt: now.toISOString(), source: 'deterministic',
    criteria: { ...publicCriteria, nearby: nearby ? { radiusKm: nearby.radiusKm, approximate: true } : null },
    notice: 'Ranked for your explicit requirements, not treatment suitability. Exact label matching does not establish medical equivalence or recommend substitution. Ask a pharmacist to verify the original label and intended use.',
    ranking: 'Safety is a mandatory gate, never a score. Label 40, strength 15, form 10, quantity fit 15, shelf life 10, optional approximate distance 10. Organization/reputation are unavailable and neutral. Ties use your shelf-life preference, then listing ID.',
    matches: matches.map((match, index) => ({ rank: index + 1, ...match })),
  }
}

async function interpretMatchQuery(viewerId, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['query', 'useAI'].includes(key)) ||
      typeof data.query !== 'string' || !data.query.trim() || data.query.trim().length > 500 ||
      (data.useAI !== undefined && typeof data.useAI !== 'boolean')) {
    fail('Provide a search sentence of at most 500 characters and an optional AI preference.')
  }
  const listings = await donations.browseDonations(viewerId)
  return interpretQuery(data.query, listings.filter((listing) => !listing.canManage), data.useAI === true)
}

module.exports = { findMatches, interpretMatchQuery }
