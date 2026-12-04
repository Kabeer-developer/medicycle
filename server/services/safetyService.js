const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const User = require('../models/User')
const { POLICY_VERSION, medicineFingerprint, evaluateSafety, assertSafety } = require('../utils/safety')
const recallRegistry = require('./recallRegistry')

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

async function requireSafetyAdmin(userId) {
  const user = await User.findById(userId).select('role status').lean()
  if (!user || user.status !== 'active' || !['ADMIN', 'SUPERADMIN'].includes(user.role)) {
    fail('An active administrator account is required for safety verification.', 403)
  }
}

async function getReviewQueue(userId, page = '1') {
  await requireSafetyAdmin(userId)
  if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) fail('Invalid review page.')
  const pageNumber = Number(page)
  const query = { availableForDonation: true }
  const [medicines, total, recalls] = await Promise.all([
    Medicine.find(query).sort({ updatedAt: -1, _id: 1 }).skip((pageNumber - 1) * 20).limit(20)
      .select('name genericName strength form manufacturer batchNumber expiryDate packagingCondition quantity availableForDonation safetyReview __v').lean(),
    Medicine.countDocuments(query),
    recallRegistry.loadRecallRegistry(),
  ])
  return {
    page: pageNumber, total, pageSize: 20,
    medicines: medicines.map(({ safetyReview, ...medicine }) => ({
      ...medicine, safety: evaluateSafety({ ...medicine, safetyReview }, { recalls }),
      verification: safetyReview ? {
        recall: safetyReview.recall, restriction: safetyReview.restriction,
        evidence: safetyReview.evidence, reviewedAt: safetyReview.reviewedAt,
      } : null,
    })),
  }
}

async function reviewMedicine(medicineId, userId, data) {
  await requireSafetyAdmin(userId)
  if (!mongoose.isObjectIdOrHexString(medicineId)) fail('Invalid medicine ID.')
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['recall', 'restriction', 'evidence', 'version'].includes(key))) {
    fail('Unsupported safety verification fields.')
  }
  for (const field of ['recall', 'restriction']) {
    if (!['Unknown', 'Clear', 'Blocked'].includes(data[field])) fail('Invalid safety verification result.')
  }
  if (typeof data.evidence !== 'string' || data.evidence.trim().length < 20 || data.evidence.trim().length > 2000) {
    fail('Record source references, jurisdiction, and the basis for both checks (20-2000 characters).')
  }
  if (!Number.isSafeInteger(data.version) || data.version < 0) fail('A valid inventory version is required.')
  const medicine = await Medicine.findById(medicineId).lean()
  if (!medicine) fail('Medicine not found.', 404)
  if (medicine.__v !== data.version) fail('Medicine changed. Refresh and verify the current details.', 409)
  const review = {
    recall: data.recall, restriction: data.restriction, evidence: data.evidence.trim(),
    reviewedBy: userId, reviewedAt: new Date(), policyVersion: POLICY_VERSION,
    fingerprint: medicineFingerprint(medicine),
  }
  const updated = await Medicine.findOneAndUpdate({ _id: medicine._id, __v: data.version }, {
    $set: { safetyReview: review }, $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true })
  if (!updated) fail('Medicine changed during verification. Refresh and check again.', 409)
  await recallRegistry.attachRecallRegistry(updated)
  return { medicine: updated.toJSON(), version: updated.__v }
}

// Future request/reservation/handover services must call this with freshly loaded transaction inputs.
async function revalidateMedicine(medicineId, { quantity, unusedConfirmed, stage }) {
  if (!['request', 'reservation', 'handover'].includes(stage)) fail('Invalid transaction safety stage.')
  if (!mongoose.isObjectIdOrHexString(medicineId)) fail('Invalid medicine ID.')
  const medicine = await Medicine.findById(medicineId).lean()
  if (!medicine) fail('Medicine not found.', 404)
  const donor = await User.findById(medicine.userId).select('status').lean()
  const recalls = await recallRegistry.loadRecallRegistry()
  const safety = assertSafety(medicine, {
    quantity, unusedConfirmed, stage, donorActive: donor?.status === 'active', recalls,
  })
  return { safety, version: medicine.__v }
}

module.exports = { requireSafetyAdmin, getReviewQueue, reviewMedicine, revalidateMedicine }
