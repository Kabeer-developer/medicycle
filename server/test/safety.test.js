const assert = require('node:assert/strict')
const { test } = require('node:test')
const { DAY_MS } = require('../utils/expiry')
const {
  POLICY_VERSION, REVIEW_VALIDITY_MS, medicineFingerprint,
  evaluateSafety: evaluateWithRegistry, assertSafety: assertWithRegistry,
} = require('../utils/safety')
const evaluateSafety = (record, options) => evaluateWithRegistry(record, { recalls: [], ...options })
const assertSafety = (record, options) => assertWithRegistry(record, { recalls: [], ...options })

const now = new Date('2026-03-01T23:59:59Z')

function medicine(overrides = {}) {
  const record = {
    name: 'Example', genericName: 'Example generic', strength: '10 mg', form: 'Tablet',
    manufacturer: 'Example manufacturer', batchNumber: 'B123', quantity: 5,
    expiryDate: new Date('2026-05-01'), packagingCondition: 'Sealed', availableForDonation: true,
    ...overrides,
  }
  record.safetyReview = {
    recall: 'Clear', restriction: 'Clear', evidence: 'Test source and jurisdiction checked for this exact pack.',
    reviewedBy: '507f1f77bcf86cd799439011', reviewedAt: now,
    fingerprint: medicineFingerprint(record), policyVersion: POLICY_VERSION,
  }
  return record
}

test('complete verified stock is eligible and produces structured time-stamped evidence', () => {
  const result = evaluateSafety(medicine(), { now })
  assert.equal(result.outcome, 'Eligible')
  assert.equal(result.eligible, true)
  assert.equal(result.checkedAt, now.toISOString())
  assert.deepEqual(result.reasons, [])
  assert.ok(result.warnings.some((warning) => warning.code === 'MANUAL_VERIFICATION'))
  assert.equal(result.reviewValidUntil, new Date(now.getTime() + REVIEW_VALIDITY_MS).toISOString())
})

test('missing registry context fails closed even when manual verification is current', () => {
  const result = evaluateWithRegistry(medicine(), { now })
  assert.equal(result.outcome, 'ReviewRequired')
  assert.ok(result.reviews.some((reason) => reason.code === 'RECALL_REGISTRY_UNCHECKED'))
})

test('expiry, packaging, quantities, consent, and donor checks cannot be overridden by verification', () => {
  for (const [changes, code] of [
    [{ expiryDate: '2026-02-28' }, 'EXPIRY_NOT_FUTURE'],
    [{ expiryDate: '2026-03-01' }, 'EXPIRY_NOT_FUTURE'],
    [{ packagingCondition: 'Open' }, 'UNSAFE_PACKAGING'],
    [{ packagingCondition: 'Damaged' }, 'UNSAFE_PACKAGING'],
    [{ quantity: 0 }, 'INVALID_QUANTITY'],
    [{ quantity: 1.5 }, 'INVALID_STOCK'],
    [{ availableForDonation: false }, 'NOT_OFFERED'],
  ]) {
    const result = evaluateSafety(medicine(changes), { now })
    assert.equal(result.outcome, 'Ineligible')
    assert.ok(result.blockers.some((reason) => reason.code === code))
  }
  const stock = medicine()
  for (const quantity of [-1, 0, '1', 6, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => assertSafety(stock, { quantity, now }), (error) => error.status === 400)
  }
  assert.equal(evaluateSafety(stock, { now, donorActive: false }).outcome, 'Ineligible')
  for (const stage of ['publish', 'edit', 'request', 'reservation', 'handover']) {
    assert.equal(evaluateSafety(stock, { now, quantity: 2, stage }).outcome, 'Ineligible')
    assert.equal(evaluateSafety(stock, { now, quantity: 2, stage, unusedConfirmed: true }).outcome, 'Eligible')
    assert.equal(evaluateSafety(stock, { now, stage, unusedConfirmed: true }).outcome, 'Ineligible')
  }
})

test('missing, placeholder, unsupported, or invalid information requires review without blocking inventory saves', () => {
  for (const changes of [
    { manufacturer: '' }, { batchNumber: 'n/a' }, { strength: '?' }, { genericName: 'Unknown' },
    { name: '- -' }, { form: 'Other' }, { form: 'invalid' },
    { packagingCondition: null }, { expiryDate: null }, { expiryDate: 'invalid' },
  ]) {
    const result = evaluateSafety(medicine(changes), { now })
    assert.equal(result.outcome, 'ReviewRequired', JSON.stringify(changes))
    assert.ok(result.reviews.length > 0)
    assert.throws(() => assertSafety(medicine(changes), { now }), /Review required/)
  }
})

test('unverified, expired, future-dated, mismatched and old-policy verifications cannot clear safety', () => {
  const stock = medicine()
  for (const patch of [
    { reviewedAt: new Date(now.getTime() - REVIEW_VALIDITY_MS) },
    { reviewedAt: new Date(now.getTime() + 1) },
    { fingerprint: 'changed' }, { policyVersion: 'old' }, { reviewedBy: null },
    { evidence: '' }, { recall: 'Unknown' }, { restriction: 'Unknown' },
  ]) {
    assert.equal(evaluateSafety({ ...stock, safetyReview: { ...stock.safetyReview, ...patch } }, { now }).outcome,
      'ReviewRequired')
  }
  assert.equal(evaluateSafety({ ...stock, safetyReview: undefined }, { now }).outcome, 'ReviewRequired')
  assert.equal(evaluateSafety(stock, { now: new Date(now.getTime() + REVIEW_VALIDITY_MS - 1) }).outcome, 'Eligible')
  for (const changes of [
    { batchNumber: 'B124' }, { genericName: 'Different ingredient' }, { strength: '20 mg' },
    { expiryDate: new Date('2026-06-01') }, { manufacturer: 'Different manufacturer' },
  ]) {
    assert.equal(evaluateSafety({ ...stock, ...changes }, { now }).outcome, 'ReviewRequired')
  }
  assert.equal(medicineFingerprint(stock), medicineFingerprint({ ...stock, name: '  EXAMPLE  ' }))
  assert.equal(evaluateSafety({ ...stock, quantity: 4 }, { now }).outcome, 'Eligible')
})

test('known recall/restriction blocks persist after expiration and identity changes, with near-expiry warnings', () => {
  for (const field of ['recall', 'restriction']) {
    const stock = medicine()
    stock.safetyReview[field] = 'Blocked'
    stock.safetyReview.reviewedAt = new Date(now.getTime() - 8 * DAY_MS)
    stock.batchNumber = 'Changed by donor'
    const result = evaluateSafety(stock, { now })
    assert.equal(result.outcome, 'Ineligible')
    assert.ok(result.blockers.some((reason) => reason.code === (field === 'recall' ? 'RECALLED' : 'RESTRICTED')))
  }
  const result = evaluateSafety(medicine({ expiryDate: '2026-03-02' }), { now })
  assert.equal(result.outcome, 'Eligible')
  assert.ok(result.warnings.some((warning) => warning.code === 'NEAR_EXPIRY'))
})
