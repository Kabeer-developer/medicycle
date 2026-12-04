const assert = require('node:assert/strict')
const { before, after, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const express = require('express')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const User = require('../models/User')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const UserLocation = require('../models/UserLocation')
const { DAY_MS, startOfDay } = require('../utils/expiry')
const { errorHandler } = require('../middleware/errorHandler')
const { generateAccessToken } = require('../utils/jwtUtils')
const donationRoutes = require('../routes/donationRoutes')
const requestRoutes = require('../routes/requestRoutes')
const { createDonation, cancelDonation } = require('../services/donationService')
const { reviewMedicine } = require('../services/safetyService')
const { updateMedicine } = require('../services/medicineService')
const { saveRecall } = require('../services/recallService')
const recallRegistry = require('../services/recallRegistry')
const {
  createRequest, listRequests, getRequest, transitionRequest,
  getRequestNotifications, markRequestNotificationRead,
} = require('../services/requestService')

let database
let donor
let recipient
let otherRecipient
let admin

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-request-tests' })
  await Promise.all([
    Medicine.init(), MedicineRequest.init(), User.init(), Recall.init(),
    RecallNotification.init(), UserLocation.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async (t) => {
  await Promise.all([
    Medicine.deleteMany({}), MedicineRequest.deleteMany({}), User.deleteMany({}),
    Recall.deleteMany({}), RecallNotification.deleteMany({}), UserLocation.deleteMany({}),
  ])
  donor = await User.create({
    email: 'request-donor@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Donor',
  })
  recipient = await User.create({
    email: 'request-recipient@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Recipient',
  })
  otherRecipient = await User.create({ email: 'other-recipient@example.test', password: 'synthetic-only' })
  admin = await User.create({ email: 'request-admin@example.test', password: 'synthetic-only', role: 'ADMIN' })
  t.mock.method(recallRegistry, 'loadRecallRegistry', async () => [])
})

async function stock(overrides = {}) {
  const medicine = await Medicine.create({
    userId: donor._id, name: 'Request medicine', genericName: 'Request generic',
    strength: '20 mg', form: 'Capsule', manufacturer: 'Request manufacturer',
    batchNumber: 'REQUEST-123', quantity: 20,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 60 * DAY_MS),
    packagingCondition: 'Sealed', availableForDonation: true, notes: 'private note',
    ...overrides,
  })
  await verify(medicine)
  return Medicine.findById(medicine._id)
}

async function verify(medicine, changes = {}) {
  const current = await Medicine.findById(medicine._id)
  return reviewMedicine(String(medicine._id), String(admin._id), {
    recall: 'Clear', restriction: 'Clear', version: current.__v,
    evidence: 'Synthetic request test source and policy check for this batch.',
    ...changes,
  })
}

async function listing(overrides = {}) {
  const medicine = await stock(overrides)
  const result = await createDonation(String(donor._id), {
    medicineId: String(medicine._id), quantity: 10, description: 'Unused sealed units.',
    unusedConfirmed: true,
  })
  return { medicine, listingId: result._id }
}

function requestData(listingId, overrides = {}) {
  return { listingId, quantity: 4, details: 'Coordinate a daytime collection.', ...overrides }
}

test('submit validates active listings, ownership, quantity, details and exact request fields', async () => {
  const { listingId } = await listing()
  const request = await createRequest(String(recipient._id), requestData(listingId))
  assert.equal(request.status, 'Pending')
  assert.equal(request.quantity, 4)
  assert.equal(request.details, 'Coordinate a daytime collection.')
  assert.equal(request.medicine.name, 'Request medicine')
  assert.equal(request.requester.isYou, true)
  assert.equal(request.donor.displayName, 'Test Donor')
  assert.equal(request.history.length, 1)
  assert.equal(request.notifications.length, 0)
  assert.equal((await Medicine.findOne({ 'donationListings._id': listingId })).quantity, 20)
  for (const invalid of [
    { quantity: 0 }, { quantity: 10.1 }, { quantity: '4' }, { quantity: 11 },
    { details: 'x'.repeat(1001) }, { details: 10 }, { donorId: String(donor._id) },
  ]) await assert.rejects(createRequest(String(otherRecipient._id), requestData(listingId, invalid)),
    (error) => error.status === 400)
  await assert.rejects(createRequest(String(donor._id), requestData(listingId)), (error) => error.status === 403)
  await assert.rejects(createRequest(String(recipient._id), requestData('bad-id')), (error) => error.status === 400)
  const unavailable = await listing()
  await cancelDonation(unavailable.listingId, String(donor._id))
  await assert.rejects(createRequest(String(recipient._id), requestData(unavailable.listingId)),
    (error) => error.status === 404)
})

test('unavailable, expired, changed, recalled and review-required listings cannot receive or approve requests', async (t) => {
  const { medicine, listingId } = await listing()
  const pending = await createRequest(String(recipient._id), requestData(listingId))
  await updateMedicine(medicine._id, String(donor._id), { packagingCondition: 'Damaged' })
  await assert.rejects(transitionRequest(pending._id, String(donor._id), 'Approved'), (error) => error.status === 409)
  await assert.rejects(createRequest(String(otherRecipient._id), requestData(listingId)), (error) => error.status === 409)

  await updateMedicine(medicine._id, String(donor._id), { packagingCondition: 'Sealed' })
  await verify(medicine)
  const approvedCandidate = await createRequest(String(otherRecipient._id), requestData(listingId))
  recallRegistry.loadRecallRegistry.mock.restore()
  await saveRecall(String(admin._id), {
    reference: 'REQUEST-RECALL-1', matchBy: 'Brand', medicineName: 'Request medicine',
    manufacturer: 'Request manufacturer', strength: '20 mg', form: 'Capsule',
    allBatches: true, batchNumbers: [], severity: 'Class II',
    reason: 'Synthetic request test recall. Do not donate affected stock.',
    sourceName: 'Synthetic test source', sourceUrl: 'https://example.test/request-recall',
    noticeDate: new Date().toISOString().slice(0, 10), status: 'Active',
    changeReason: 'Synthetic test notice',
  })
  await assert.rejects(createRequest(String(otherRecipient._id), requestData(listingId)), (error) => error.status === 409)
  await assert.rejects(transitionRequest(approvedCandidate._id, String(donor._id), 'Approved'),
    (error) => error.status === 409)
  assert.equal((await getRequest(approvedCandidate._id, String(otherRecipient._id))).status, 'Pending')

  const outage = t.mock.method(recallRegistry, 'loadRecallRegistry', async () => {
    const error = new Error('Recall registry unavailable.')
    error.status = 503
    throw error
  })
  await assert.rejects(createRequest(String(otherRecipient._id), requestData(listingId)), (error) => error.status === 503)
  await assert.rejects(transitionRequest(approvedCandidate._id, String(donor._id), 'Approved'),
    (error) => error.status === 503)
  outage.mock.restore()
})

test('only one active request per recipient/listing; rejected and cancelled requests can be tried again', async () => {
  const { listingId } = await listing()
  const attempts = await Promise.allSettled([
    createRequest(String(recipient._id), requestData(listingId)),
    createRequest(String(recipient._id), requestData(listingId, { quantity: 5 })),
  ])
  assert.equal(attempts.filter((item) => item.status === 'fulfilled').length, 1)
  assert.equal(attempts.filter((item) => item.status === 'rejected' && item.reason.status === 409).length, 1)
  let request = (await listRequests(String(recipient._id), { scope: 'outgoing' })).requests[0]
  await assert.rejects(createRequest(String(recipient._id), requestData(listingId)), (error) => error.status === 409)
  await transitionRequest(request._id, String(donor._id), 'Rejected')
  request = await createRequest(String(recipient._id), requestData(listingId))
  await transitionRequest(request._id, String(recipient._id), 'Cancelled')
  const retry = await createRequest(String(recipient._id), requestData(listingId))
  assert.equal(retry.status, 'Pending')
})

test('donor approves and rejects; recipient cancels; terminal statuses and ownership are enforced', async () => {
  const { medicine, listingId } = await listing()
  const approvedCandidate = await createRequest(String(recipient._id), requestData(listingId))
  await assert.rejects(transitionRequest(approvedCandidate._id, String(otherRecipient._id), 'Approved'),
    (error) => error.status === 403)
  await assert.rejects(transitionRequest(approvedCandidate._id, String(recipient._id), 'Approved'),
    (error) => error.status === 403)
  const approved = await transitionRequest(approvedCandidate._id, String(donor._id), 'Approved')
  assert.equal(approved.status, 'Approved')
  assert.equal(approved.history.map((item) => item.action).join(','), 'Submitted,Approved')
  assert.equal((await Medicine.findById(medicine._id)).quantity, 20)
  assert.equal((await Medicine.findById(medicine._id)).donationListings[0].quantity, 10)
  await assert.rejects(transitionRequest(approved._id, String(recipient._id), 'Cancelled'), (error) => error.status === 409)
  await assert.rejects(transitionRequest(approved._id, String(donor._id), 'Rejected'), (error) => error.status === 409)

  const rejectedCandidate = await createRequest(String(otherRecipient._id), requestData(listingId))
  const rejected = await transitionRequest(rejectedCandidate._id, String(donor._id), 'Rejected')
  assert.equal(rejected.status, 'Rejected')
  await assert.rejects(transitionRequest(rejected._id, String(donor._id), 'Approved'), (error) => error.status === 409)

  const cancelledCandidate = await createRequest(String(otherRecipient._id), requestData(listingId))
  const cancelled = await transitionRequest(cancelledCandidate._id, String(otherRecipient._id), 'Cancelled')
  assert.equal(cancelled.status, 'Cancelled')
  await assert.rejects(transitionRequest(cancelled._id, String(otherRecipient._id), 'Cancelled'), (error) => error.status === 409)
  await assert.rejects(transitionRequest(cancelled._id, String(donor._id), 'Rejected'), (error) => error.status === 409)
})

test('incoming/outgoing histories and notifications remain participant-scoped and mark-read is idempotent', async () => {
  const { listingId } = await listing()
  const request = await createRequest(String(recipient._id), requestData(listingId))
  let received = await getRequestNotifications(String(donor._id))
  assert.equal(received.total, 1)
  assert.equal(received.unread, 1)
  assert.equal(received.notifications[0].event, 'Received')
  const incoming = await listRequests(String(donor._id), { scope: 'incoming' })
  assert.equal(incoming.requests[0].requester.displayName, 'Test Recipient')
  assert.equal(incoming.requests[0].canApprove, true)
  assert.equal((await listRequests(String(donor._id), { scope: 'outgoing' })).total, 0)
  assert.equal((await listRequests(String(recipient._id), { scope: 'outgoing' })).total, 1)
  assert.equal((await listRequests(String(otherRecipient._id))).total, 0)
  await assert.rejects(getRequest(request._id, String(otherRecipient._id)), (error) => error.status === 404)
  await assert.rejects(markRequestNotificationRead(received.notifications[0]._id, String(recipient._id)),
    (error) => error.status === 404)
  assert.deepEqual(await markRequestNotificationRead(received.notifications[0]._id, String(donor._id)), { read: true })
  assert.deepEqual(await markRequestNotificationRead(received.notifications[0]._id, String(donor._id)), { read: true })
  received = await getRequestNotifications(String(donor._id), { unread: 'true' })
  assert.equal(received.total, 0)
  assert.equal(received.unread, 0)

  await transitionRequest(request._id, String(donor._id), 'Approved')
  const outgoingNotifications = await getRequestNotifications(String(recipient._id))
  assert.equal(outgoingNotifications.notifications[0].event, 'Approved')
  assert.equal(outgoingNotifications.notifications[0].status, 'Approved')
  assert.equal(outgoingNotifications.unread, 1)
  assert.equal((await listRequests(String(donor._id), { status: 'Approved' })).requests[0].notifications.length, 1)
  assert.equal((await listRequests(String(recipient._id), { status: 'Approved' })).requests[0].notifications.length, 1)
})

test('request routes enforce authentication, no-cache, participant access, and strict status transitions', async (t) => {
  const { listingId } = await listing()
  const app = express()
  app.use(express.json())
  app.use('/api/donations', donationRoutes)
  app.use('/api/requests', requestRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api`
  const headersFor = (id) => ({
    Authorization: `Bearer ${generateAccessToken(String(id), 'USER')}`,
    'Content-Type': 'application/json',
  })
  assert.equal((await fetch(`${url}/requests`)).status, 401)
  assert.equal((await fetch(`${url}/requests/notifications`)).status, 401)
  const headers = headersFor(recipient._id)
  const response = await fetch(`${url}/requests`, {
    method: 'POST', headers, body: JSON.stringify(requestData(listingId)),
  })
  assert.equal(response.status, 201)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const request = await response.json()
  const read = await fetch(`${url}/requests/${request._id}`, { headers })
  assert.equal(read.status, 200)
  assert.equal((await fetch(`${url}/requests/${request._id}`, { headers: headersFor(otherRecipient._id) })).status, 404)
  assert.equal((await fetch(`${url}/requests/${request._id}/approve`, { method: 'PATCH', headers })).status, 403)
  const approved = await fetch(`${url}/requests/${request._id}/approve`, {
    method: 'PATCH', headers: headersFor(donor._id),
  })
  assert.equal(approved.status, 200)
  assert.equal((await approved.json()).status, 'Approved')
  const notifications = await fetch(`${url}/requests/notifications?unread=true`, { headers })
  assert.equal(notifications.status, 200)
  assert.equal((await notifications.json()).unread, 1)
  for (const body of [
    null, [], {}, requestData(listingId, { quantity: '4' }), requestData(listingId, { quantity: 1.1 }),
    requestData(listingId, { medicineId: String(listingId) }), requestData(listingId, { details: 'x'.repeat(1001) }),
  ]) {
    const invalid = await fetch(`${url}/requests`, {
      method: 'POST', headers, body: JSON.stringify(body),
    })
    assert.equal(invalid.status, 400, JSON.stringify(body))
  }
  for (const query of ['?scope=unknown', '?status=Complete', '?page=0', '?other=true']) {
    assert.equal((await fetch(`${url}/requests${query}`, { headers })).status, 400)
  }
  assert.equal((await fetch(`${url}/requests/notifications?unread=maybe`, { headers })).status, 400)
})
