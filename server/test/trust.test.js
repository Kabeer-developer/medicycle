const assert = require('node:assert/strict')
const { after, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const express = require('express')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { errorHandler } = require('../middleware/errorHandler')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const Review = require('../models/Review')
const User = require('../models/User')
const { createDonation } = require('../services/donationService')
const { createRequest, transitionRequest } = require('../services/requestService')
const { reserveApprovedRequest } = require('../services/reservationService')
const {
  initiateHandover, scanHandoverQr, confirmHandover, receiveHandover,
} = require('../services/handoverService')
const { reviewMedicine } = require('../services/safetyService')
const trustService = require('../services/trustService')
const trustRoutes = require('../routes/trustRoutes')
const recallRegistry = require('../services/recallRegistry')
const { DAY_MS, startOfDay } = require('../utils/expiry')
const { generateAccessToken } = require('../utils/jwtUtils')

let database
let donor
let recipient
let outsider
let admin

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-trust-tests' })
  await Promise.all([
    Medicine.init(), MedicineRequest.init(), Organization.init(), Recall.init(),
    RecallNotification.init(), Review.init(), User.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async (t) => {
  await Promise.all([
    Medicine.deleteMany({}), MedicineRequest.deleteMany({}), Organization.deleteMany({}),
    Recall.deleteMany({}), RecallNotification.deleteMany({}), Review.deleteMany({}), User.deleteMany({}),
  ])
  donor = await User.create({ email: 'trust-donor@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Donor' })
  recipient = await User.create({ email: 'trust-recipient@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Recipient' })
  outsider = await User.create({ email: 'trust-outsider@example.test', password: 'synthetic-only' })
  admin = await User.create({ email: 'trust-admin@example.test', password: 'synthetic-only', role: 'ADMIN' })
  t.mock.method(recallRegistry, 'loadRecallRegistry', async () => [])
})

async function verifiedMedicine() {
  const medicine = await Medicine.create({
    userId: donor._id,
    name: 'Trust test medicine',
    genericName: 'Trust generic',
    strength: '10 mg',
    form: 'Tablet',
    manufacturer: 'Synthetic manufacturer',
    batchNumber: 'TRUST-123',
    quantity: 5,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed',
    availableForDonation: true,
  })
  const current = await Medicine.findById(medicine._id)
  await reviewMedicine(String(medicine._id), String(admin._id), {
    recall: 'Clear',
    restriction: 'Clear',
    version: current.__v,
    evidence: 'Synthetic test source and current policy review for this batch.',
  })
  return Medicine.findById(medicine._id)
}

async function completedHandover({ organizationId } = {}) {
  const medicine = await verifiedMedicine()
  if (organizationId) {
    await Organization.updateOne({ _id: organizationId }, { $addToSet: { inventoryMedicineIds: medicine._id } })
  }
  const listing = await createDonation(String(donor._id), {
    medicineId: String(medicine._id),
    quantity: 3,
    description: 'Synthetic unused sealed units.',
    unusedConfirmed: true,
    ...(organizationId ? { organizationId: String(organizationId) } : {}),
  })
  const request = await createRequest(String(recipient._id), {
    listingId: listing._id,
    quantity: 2,
    details: 'Synthetic handover test.',
  })
  await transitionRequest(request._id, String(donor._id), 'Approved')
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const initiated = await initiateHandover(reservation._id, String(donor._id))
  const qr = JSON.parse(initiated.qrPayload)
  await scanHandoverQr(initiated.handover._id, qr.token, String(recipient._id))
  await confirmHandover(initiated.handover._id, String(donor._id))
  const completed = await receiveHandover(initiated.handover._id, String(recipient._id))
  return { medicine, listing, request, handoverId: completed._id }
}

test('completed handovers permit one anonymous transaction-bound review per participant and update profiles only after moderation', async () => {
  const organization = await Organization.create({
    ownerId: donor._id,
    name: 'Synthetic Community Organization',
    type: 'CommunityOrganization',
    registrationNumber: 'TRUST-ORG-1',
    description: 'Synthetic organization fixture.',
    contactEmail: 'trust-org@example.test',
    address: { city: 'Test City', country: 'Testland' },
    status: 'Active',
    verificationStatus: 'Verified',
    verifiedAt: new Date(),
    verifiedBy: admin._id,
  })
  const { handoverId } = await completedHandover({ organizationId: organization._id })
  const storedMedicine = await Medicine.findOne({ 'donationListings.reservations.handovers._id': handoverId }).lean()
  const storedHandover = storedMedicine.donationListings[0].reservations[0].handovers[0]
  assert.equal(storedHandover.safetyPolicyVersionAtCompletion, '1')

  await assert.rejects(
    trustService.submitReview(String(outsider._id), { handoverId, rating: 5 }),
    (error) => error.status === 403
  )
  const donorReview = await trustService.submitReview(String(donor._id), {
    handoverId, rating: 5, tags: ['Communication', 'Punctuality'], comment: 'Arranged a clear pickup time.',
  })
  assert.equal(donorReview.review.status, 'Pending')
  assert.equal((await trustService.reviewEligibility(String(recipient._id), handoverId)).targetType, 'Organization')
  const organizationReview = await trustService.submitReview(String(recipient._id), {
    handoverId, rating: 4, tags: ['Respectful'],
  })
  assert.equal(organizationReview.review.status, 'Pending')
  await assert.rejects(
    trustService.submitReview(String(donor._id), { handoverId, rating: 3 }),
    (error) => error.status === 409
  )
  await assert.rejects(
    trustService.submitReview(String(recipient._id), { handoverId, rating: 3 }),
    (error) => error.status === 409
  )

  const pendingProfile = await trustService.organizationTrustProfile(String(organization._id))
  assert.equal(pendingProfile.profile.completedTransactions, 1)
  assert.equal(pendingProfile.profile.reviewCount, 0)
  assert.equal(pendingProfile.profile.badges.find((badge) => badge.id === 'verified-organization').earned, true)
  assert.equal(pendingProfile.profile.badges.find((badge) => badge.id === 'safety-compliant').earned, false)

  const queue = await trustService.listReviewQueue(String(admin._id), { status: 'Pending' })
  assert.equal(queue.total, 2)
  const publishTarget = queue.reviews.find((review) => review.revieweeType === 'Organization')
  const published = await trustService.moderateReview(String(admin._id), publishTarget._id, {
    action: 'Publish', reason: 'Transaction details and comment reviewed.', version: publishTarget.version,
  })
  assert.equal(published.review.status, 'Published')

  const publicProfile = await trustService.organizationTrustProfile(String(organization._id))
  assert.equal(publicProfile.profile.reviewCount, 1)
  assert.equal(publicProfile.profile.averageRating, 4)
  assert.deepEqual(Object.keys(publicProfile.profile.reviews[0]).sort(),
    ['_id', 'createdAt', 'rating', 'reviewer', 'tags'])
  assert.equal(publicProfile.profile.reviews[0].reviewer, 'Verified transaction participant')

  const rejectionTarget = queue.reviews.find((review) => review.revieweeType === 'User')
  await trustService.moderateReview(String(admin._id), rejectionTarget._id, {
    action: 'Reject', reason: 'The submitted wording needs policy review.', version: rejectionTarget.version,
  })
  const donorHistory = await trustService.listMyReviews(String(donor._id))
  assert.equal(donorHistory.reviews[0].status, 'Rejected')
  assert.equal(donorHistory.reviews[0].moderationReason, 'The submitted wording needs policy review.')
  const recipientProfile = await trustService.userTrustProfile(String(recipient._id))
  assert.equal(recipientProfile.profile.completedTransactions, 1)
  assert.equal(recipientProfile.profile.reviewCount, 0)
})

test('reviews are unavailable before the two-party handover is complete', async () => {
  const medicine = await verifiedMedicine()
  const listing = await createDonation(String(donor._id), {
    medicineId: String(medicine._id), quantity: 3, description: '',
    unusedConfirmed: true,
  })
  const request = await createRequest(String(recipient._id), { listingId: listing._id, quantity: 1 })
  await transitionRequest(request._id, String(donor._id), 'Approved')
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const initiated = await initiateHandover(reservation._id, String(donor._id))
  await assert.rejects(
    trustService.submitReview(String(donor._id), { handoverId: initiated.handover._id, rating: 5 }),
    (error) => error.status === 409
  )
  await assert.rejects(
    trustService.reviewEligibility(String(recipient._id), initiated.handover._id),
    (error) => error.status === 409
  )
})

test('recorded completion history determines badges without self-reported trust scores', async () => {
  const now = new Date()
  await Medicine.create({
    userId: donor._id,
    name: 'Badge history medicine',
    genericName: 'Badge generic',
    strength: '10 mg',
    form: 'Tablet',
    manufacturer: 'Synthetic manufacturer',
    batchNumber: 'BADGE-123',
    quantity: 0,
    expiryDate: new Date(startOfDay(now).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed',
    availableForDonation: false,
    donationListings: [{
      quantity: 0,
      status: 'Completed',
      unusedConfirmed: true,
      reservations: [{
        requestId: new mongoose.Types.ObjectId(),
        requesterId: recipient._id,
        quantity: 1,
        status: 'Completed',
        expiresAt: now,
        createdAt: now,
        endedAt: now,
        releaseReason: 'TransferCompleted',
        history: [{ action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: now }],
        handovers: Array.from({ length: 10 }, () => ({
          status: 'Completed',
          qrExpiresAt: now,
          initiatedAt: now,
          expiresAt: now,
          completedAt: now,
          safetyPolicyVersionAtCompletion: '1',
          history: [
            { action: 'Initiated', status: 'Initiated', actorType: 'Donor', createdAt: now },
            { action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: now },
          ],
        })),
      }],
    }],
  })
  const result = await trustService.userTrustProfile(String(donor._id))
  assert.equal(result.profile.completedTransactions, 10)
  assert.equal(result.profile.badges.find((badge) => badge.id === 'experienced-donor').earned, true)
  assert.equal(result.profile.badges.find((badge) => badge.id === 'perfect-completion').earned, true)
  assert.equal(result.profile.badges.find((badge) => badge.id === 'safety-compliant').earned, true)
})

test('trust HTTP routes authenticate profiles and enforce private review and moderation access', async (t) => {
  const app = express()
  app.use(express.json())
  app.use('/api/trust', trustRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/trust`
  const headersFor = (user) => ({
    Authorization: `Bearer ${generateAccessToken(String(user._id), user.role)}`,
    'Content-Type': 'application/json',
  })

  assert.equal((await fetch(`${url}/users/${donor._id}`)).status, 401)
  const profileResponse = await fetch(`${url}/users/${donor._id}`, { headers: headersFor(donor) })
  assert.equal(profileResponse.status, 200)
  assert.equal(profileResponse.headers.get('cache-control'), 'no-store')
  const profile = await profileResponse.json()
  assert.equal(profile.profile.displayName, 'Test Donor')
  assert.equal('email' in profile.profile, false)
  assert.equal('phone' in profile.profile, false)
  assert.equal((await fetch(`${url}/admin/reviews`, { headers: headersFor(donor) })).status, 403)
  const invalidReview = await fetch(`${url}/reviews`, {
    method: 'POST',
    headers: headersFor(donor),
    body: JSON.stringify({ handoverId: new mongoose.Types.ObjectId(), rating: 5, reviewerId: recipient._id }),
  })
  assert.equal(invalidReview.status, 400)
})
