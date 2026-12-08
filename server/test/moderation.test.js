const assert = require('node:assert/strict')
const { after, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { createApp } = require('../app')
const AbuseReport = require('../models/AbuseReport')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Notification = require('../models/Notification')
const Organization = require('../models/Organization')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const Review = require('../models/Review')
const TrustEvent = require('../models/TrustEvent')
const User = require('../models/User')
const moderationService = require('../services/moderationService')
const { generateAccessToken, generateRefreshToken } = require('../utils/jwtUtils')
const { DAY_MS, startOfDay } = require('../utils/expiry')

let database
let reporter
let secondReporter
let thirdReporter
let target
let admin
let superAdmin

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-moderation-tests' })
  await Promise.all([
    AbuseReport.init(), Medicine.init(), MedicineRequest.init(), Notification.init(),
    Organization.init(), Recall.init(), RecallNotification.init(), Review.init(),
    TrustEvent.init(), User.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async () => {
  await Promise.all([
    AbuseReport.deleteMany({}), Medicine.deleteMany({}), MedicineRequest.deleteMany({}),
    Notification.deleteMany({}), Organization.deleteMany({}), Recall.deleteMany({}),
    RecallNotification.deleteMany({}), Review.deleteMany({}), TrustEvent.deleteMany({}), User.deleteMany({}),
  ])
  reporter = await User.create({ email: 'reporter@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Reporter' })
  secondReporter = await User.create({ email: 'reporter-two@example.test', password: 'synthetic-only' })
  thirdReporter = await User.create({ email: 'reporter-three@example.test', password: 'synthetic-only' })
  target = await User.create({ email: 'reported-user@example.test', password: 'synthetic-only', firstName: 'Reported', lastName: 'Member' })
  admin = await User.create({ email: 'moderator@example.test', password: 'synthetic-only', role: 'ADMIN' })
  superAdmin = await User.create({ email: 'super-moderator@example.test', password: 'synthetic-only', role: 'SUPERADMIN' })
})

async function createListing(owner = target) {
  const medicine = await Medicine.create({
    userId: owner._id,
    name: 'Reported synthetic medicine',
    genericName: 'Synthetic generic',
    strength: '10 mg',
    form: 'Tablet',
    manufacturer: 'Synthetic manufacturer',
    batchNumber: 'REPORT-123',
    quantity: 5,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed',
    availableForDonation: true,
    donationListings: [{
      quantity: 3,
      description: 'Synthetic listing fixture.',
      status: 'Active',
      unusedConfirmed: true,
    }],
  })
  return medicine.donationListings[0]._id
}

async function createPublishedReview(author = target) {
  return Review.create({
    handoverId: new mongoose.Types.ObjectId(),
    reviewerId: author._id,
    reviewerRole: 'Recipient',
    revieweeType: 'User',
    revieweeId: reporter._id,
    rating: 1,
    comment: 'Synthetic review fixture for moderation.',
    status: 'Published',
    history: [{ action: 'Submitted', actorId: author._id }],
  })
}

function reportInput(targetType, targetId, category) {
  return {
    targetType,
    targetId: String(targetId),
    category,
    description: 'Synthetic report details for an integration test.',
  }
}

test('users can report accounts, listings, and published reviews once, with private report history', async () => {
  const listingId = await createListing()
  const review = await createPublishedReview()
  const userReport = await moderationService.createReport(String(reporter._id),
    reportInput('User', target._id, 'Harassment'))
  const listingReport = await moderationService.createReport(String(reporter._id),
    reportInput('Listing', listingId, 'UnsafeListing'))
  const reviewReport = await moderationService.createReport(String(reporter._id),
    reportInput('Review', review._id, 'InappropriateReview'))

  assert.equal(userReport.report.status, 'Open')
  assert.equal(listingReport.report.targetType, 'Listing')
  assert.equal(reviewReport.report.targetType, 'Review')
  await assert.rejects(
    moderationService.createReport(String(reporter._id), reportInput('User', target._id, 'Fraud')),
    (error) => error.status === 409
  )
  await assert.rejects(
    moderationService.createReport(String(reporter._id), reportInput('User', reporter._id, 'Harassment')),
    (error) => error.status === 400
  )
  await assert.rejects(
    moderationService.createReport(String(target._id), reportInput('Review', review._id, 'InappropriateReview')),
    (error) => error.status === 400
  )

  const ownReports = await moderationService.listMyReports(String(reporter._id))
  assert.equal(ownReports.total, 3)
  assert.ok(ownReports.reports.every((item) => item.description.includes('Synthetic report details')))
  assert.equal('history' in ownReports.reports[0], false)
  assert.equal('investigationNote' in ownReports.reports[0], false)
  assert.equal(await TrustEvent.countDocuments({ eventType: 'ReportSubmitted' }), 3)
})

test('suspicious report volume creates review signals without automatically sanctioning an account', async () => {
  const targets = await Promise.all(Array.from({ length: 5 }, (_, index) =>
    User.create({ email: `report-target-${index}@example.test`, password: 'synthetic-only' })))
  for (const user of targets) {
    await moderationService.createReport(String(reporter._id),
      reportInput('User', user._id, 'Other'))
  }
  const massReportEvents = await TrustEvent.find({ eventType: 'SuspiciousMassReporting' }).lean()
  assert.equal(massReportEvents.length, 1)
  assert.equal(massReportEvents[0].subjectUserId.toString(), String(reporter._id))
  assert.equal((await User.findById(reporter._id)).status, 'active')

  await moderationService.createReport(String(reporter._id), reportInput('User', target._id, 'Fraud'))
  await moderationService.createReport(String(secondReporter._id), reportInput('User', target._id, 'Fraud'))
  await moderationService.createReport(String(thirdReporter._id), reportInput('User', target._id, 'Fraud'))
  assert.equal(await TrustEvent.countDocuments({ eventType: 'ReportVolumeSpike', targetId: target._id }), 1)
})

test('admins investigate, resolve, and dismiss reports with an immutable audit trail', async () => {
  const first = await moderationService.createReport(String(reporter._id),
    reportInput('User', target._id, 'Harassment'))
  const secondTarget = await User.create({ email: 'dismiss-target@example.test', password: 'synthetic-only' })
  const second = await moderationService.createReport(String(reporter._id),
    reportInput('User', secondTarget._id, 'Privacy'))
  await assert.rejects(
    moderationService.listReports(String(reporter._id)),
    (error) => error.status === 403
  )

  const queue = await moderationService.listReports(String(admin._id))
  assert.equal(queue.total, 2)
  const investigated = await moderationService.moderateReport(String(admin._id), first.report._id, {
    action: 'Investigate', reason: 'Checking the report against platform records.',
    version: queue.reports.find((item) => item._id === first.report._id).version,
  })
  assert.equal(investigated.report.status, 'InReview')
  const resolved = await moderationService.moderateReport(String(admin._id), first.report._id, {
    action: 'Resolve', reason: 'Investigation confirmed the report and action was taken.',
    version: investigated.report.version,
  })
  assert.equal(resolved.report.status, 'Resolved')
  const dismissed = await moderationService.moderateReport(String(admin._id), second.report._id, {
    action: 'Dismiss', reason: 'Available evidence did not support the report.',
    version: queue.reports.find((item) => item._id === second.report._id).version,
  })
  assert.equal(dismissed.report.status, 'Dismissed')
  assert.deepEqual(resolved.report.history.map((item) => item.action), ['Submitted', 'Investigated', 'Resolved'])
  assert.equal(await TrustEvent.countDocuments({ eventType: 'ReportInvestigated' }), 1)
  assert.equal(await TrustEvent.countDocuments({ eventType: 'ReportResolved' }), 1)
  assert.equal(await TrustEvent.countDocuments({ eventType: 'ReportDismissed' }), 1)
  await assert.rejects(
    moderationService.moderateReport(String(admin._id), first.report._id, {
      action: 'Dismiss', reason: 'Attempt to modify a closed report.', version: resolved.report.version,
    }),
    (error) => error.status === 409
  )
  const followUp = await moderationService.createReport(String(reporter._id),
    reportInput('User', target._id, 'Fraud'))
  assert.equal(followUp.report.status, 'Open')
})

test('moderation flags, suspends, reactivates, and deactivates with role checks and durable history', async (t) => {
  const current = await User.findById(target._id).lean()
  await assert.rejects(
    moderationService.moderateUser(String(reporter._id), String(target._id), {
      action: 'Flag', reason: 'Unauthorized flagging attempt.', version: current.__v,
    }),
    (error) => error.status === 403
  )
  const flagged = await moderationService.moderateUser(String(admin._id), String(target._id), {
    action: 'Flag', reason: 'Multiple reports require moderator review.', version: current.__v,
  })
  assert.equal(flagged.user.moderationStatus, 'Flagged')
  const suspended = await moderationService.moderateUser(String(admin._id), String(target._id), {
    action: 'Suspend', reason: 'Temporary restriction during an active investigation.', version: flagged.user.version,
  })
  assert.equal(suspended.user.status, 'suspended')
  await assert.rejects(
    moderationService.moderateUser(String(admin._id), String(admin._id), {
      action: 'Suspend', reason: 'Self suspension is not allowed.', version: admin.__v,
    }),
    (error) => error.status === 403
  )

  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const token = generateAccessToken(String(target._id), 'USER')
  const protectedResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/trust/users/${target._id}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  assert.equal(protectedResponse.status, 403)
  const locationRevocationResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/location`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  assert.equal(locationRevocationResponse.status, 200)
  const profileUpdateResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/profile`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName: 'Blocked update' }),
  })
  assert.equal(profileUpdateResponse.status, 403)
  const passwordResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/change-password`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ oldPassword: 'synthetic-only', newPassword: 'another-synthetic' }),
  })
  assert.equal(passwordResponse.status, 403)
  const refreshResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: generateRefreshToken(String(target._id)) }),
  })
  assert.equal(refreshResponse.status, 403)

  const reactivated = await moderationService.moderateUser(String(admin._id), String(target._id), {
    action: 'Reactivate', reason: 'Investigation completed; restore account access.', version: suspended.user.version,
  })
  assert.equal(reactivated.user.status, 'active')
  assert.equal(reactivated.user.moderationStatus, 'Flagged')
  const unflagged = await moderationService.moderateUser(String(admin._id), String(target._id), {
    action: 'Unflag', reason: 'No remaining trust signal requires an account flag.', version: reactivated.user.version,
  })
  assert.equal(unflagged.user.moderationStatus, 'Clear')
  const deactivated = await moderationService.moderateUser(String(superAdmin._id), String(target._id), {
    action: 'Deactivate', reason: 'Account deactivated after final moderator review.', version: unflagged.user.version,
  })
  assert.equal(deactivated.user.status, 'deactivated')
  assert.deepEqual(deactivated.user.moderationHistory.map((item) => item.action),
    ['Flagged', 'Suspended', 'Reactivated', 'Unflagged', 'Deactivated'])
  assert.equal(await TrustEvent.countDocuments({ eventType: 'AccountDeactivated' }), 1)
  await assert.rejects(
    moderationService.moderateUser(String(admin._id), String(target._id), {
      action: 'Reactivate', reason: 'A deactivated account cannot be restored.', version: deactivated.user.version,
    }),
    (error) => error.status === 409
  )
})

test('moderation HTTP endpoints enforce current account roles and strict request fields', async (t) => {
  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/moderation`
  const headersFor = (user) => ({
    Authorization: `Bearer ${generateAccessToken(String(user._id), user.role)}`,
    'Content-Type': 'application/json',
  })
  assert.equal((await fetch(`${url}/admin/reports`)).status, 401)
  assert.equal((await fetch(`${url}/admin/reports`, { headers: headersFor(reporter) })).status, 403)

  const response = await fetch(url, {
    method: 'POST',
    headers: headersFor(reporter),
    body: JSON.stringify({
      ...reportInput('User', target._id, 'Harassment'),
      reporterId: target._id,
    }),
  })
  assert.equal(response.status, 400)
  const authorized = await fetch(`${url}/admin/reports`, { headers: headersFor(admin) })
  assert.equal(authorized.status, 200)
  assert.equal((await authorized.json()).total, 0)
})

test('admins can search accounts for moderation without exposing email addresses', async (t) => {
  const current = await User.findById(target._id).lean()
  await moderationService.moderateUser(String(admin._id), String(target._id), {
    action: 'Flag', reason: 'Follow-up moderation outside the report queue.', version: current.__v,
  })

  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/moderation/admin/users`
  const response = await fetch(`${url}?search=${encodeURIComponent(target.email)}`, {
    headers: { Authorization: `Bearer ${generateAccessToken(String(admin._id), admin.role)}` },
  })
  assert.equal(response.status, 200)
  const result = await response.json()
  assert.equal(result.total, 1)
  assert.equal(result.users[0].moderationStatus, 'Flagged')
  assert.equal(result.users[0]._id, String(target._id))
  assert.equal(JSON.stringify(result).includes(target.email), false)

  const literalSearch = await fetch(`${url}?search=${encodeURIComponent('.*')}`, {
    headers: { Authorization: `Bearer ${generateAccessToken(String(admin._id), admin.role)}` },
  })
  assert.equal((await literalSearch.json()).total, 0)

  const forbidden = await fetch(`${url}?search=reported`, {
    headers: { Authorization: `Bearer ${generateAccessToken(String(reporter._id), reporter.role)}` },
  })
  assert.equal(forbidden.status, 403)
})
