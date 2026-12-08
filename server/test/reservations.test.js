const assert = require('node:assert/strict')
const { before, after, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const express = require('express')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const User = require('../models/User')
const UserLocation = require('../models/UserLocation')
const IdempotencyRecord = require('../models/IdempotencyRecord')
const { DAY_MS, startOfDay } = require('../utils/expiry')
const { errorHandler } = require('../middleware/errorHandler')
const { generateAccessToken } = require('../utils/jwtUtils')
const requestRoutes = require('../routes/requestRoutes')
const donationRoutes = require('../routes/donationRoutes')
const reservationRoutes = require('../routes/reservationRoutes')
const handoverRoutes = require('../routes/handoverRoutes')
const { createDonation, cancelDonation, editDonation, browseDonations, getDonation } = require('../services/donationService')
const { createRequest, transitionRequest, listRequests } = require('../services/requestService')
const { reviewMedicine } = require('../services/safetyService')
const { updateMedicine, updateMedicineQuantity, deleteMedicine } = require('../services/medicineService')
const { saveRecall } = require('../services/recallService')
const recallRegistry = require('../services/recallRegistry')
const {
  RESERVATION_DURATION_MS, expireReservationsForMedicine, reconcileReservationsForMedicine,
  listReservations, reserveApprovedRequest, cancelReservation,
} = require('../services/reservationService')
const {
  initiateHandover, refreshHandoverQr, scanHandoverQr,
  confirmHandover, receiveHandover, listHandovers,
} = require('../services/handoverService')

let database
let donor
let recipient
let secondRecipient
let thirdRecipient
let admin

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-reservation-tests' })
  await Promise.all([
    Medicine.init(), MedicineRequest.init(), Recall.init(),
    RecallNotification.init(), User.init(), UserLocation.init(),
    IdempotencyRecord.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async (t) => {
  await Promise.all([
    Medicine.deleteMany({}), MedicineRequest.deleteMany({}), Recall.deleteMany({}),
    RecallNotification.deleteMany({}), User.deleteMany({}), UserLocation.deleteMany({}),
    IdempotencyRecord.deleteMany({}),
  ])
  donor = await User.create({ email: 'reserve-donor@example.test', password: 'synthetic-only', firstName: 'Fixture', lastName: 'Donor' })
  recipient = await User.create({ email: 'reserve-one@example.test', password: 'synthetic-only', firstName: 'Fixture', lastName: 'One' })
  secondRecipient = await User.create({ email: 'reserve-two@example.test', password: 'synthetic-only', firstName: 'Fixture', lastName: 'Two' })
  thirdRecipient = await User.create({ email: 'reserve-three@example.test', password: 'synthetic-only' })
  admin = await User.create({ email: 'reserve-admin@example.test', password: 'synthetic-only', role: 'ADMIN' })
  t.mock.method(recallRegistry, 'loadRecallRegistry', async () => [])
})

async function stock(overrides = {}) {
  const medicine = await Medicine.create({
    userId: donor._id, name: 'Reservation medicine', genericName: 'Reservation generic',
    strength: '50 mg', form: 'Capsule', manufacturer: 'Reservation manufacturer',
    batchNumber: 'RESERVE-123', quantity: 20,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 60 * DAY_MS),
    packagingCondition: 'Sealed', availableForDonation: true, ...overrides,
  })
  await verify(medicine)
  return Medicine.findById(medicine._id)
}

async function verify(medicine, changes = {}) {
  const current = await Medicine.findById(medicine._id)
  return reviewMedicine(String(medicine._id), String(admin._id), {
    recall: 'Clear', restriction: 'Clear', version: current.__v,
    evidence: 'Synthetic reservation test source and policy check for this batch.',
    ...changes,
  })
}

async function offer(overrides = {}) {
  const medicine = await stock(overrides)
  const listing = await createDonation(String(donor._id), {
    medicineId: String(medicine._id), quantity: 10,
    description: 'Synthetic unused sealed units.', unusedConfirmed: true,
  })
  return { medicine, listingId: listing._id }
}

async function approvedRequest(listingId, requester, quantity = 4) {
  const request = await createRequest(String(requester._id), { listingId, quantity, details: 'Synthetic pickup arrangement.' })
  await transitionRequest(request._id, String(donor._id), 'Approved')
  return request
}

test('approved request atomically reserves units without reducing total stock, and all discovery shows current availability', async () => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient, 4)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  assert.equal(reservation.status, 'Active')
  assert.equal(reservation.quantity, 4)
  assert.equal(reservation.listingQuantity, 10)
  assert.equal(reservation.reservedQuantity, 4)
  assert.equal(reservation.availableQuantity, 6)
  assert.equal(new Date(reservation.expiresAt).getTime() - new Date(reservation.createdAt).getTime(), RESERVATION_DURATION_MS)
  assert.equal(reservation.history[0].action, 'Reserved')

  const stored = await Medicine.findById(medicine._id)
  assert.equal(stored.quantity, 20)
  assert.equal(stored.donationListings[0].quantity, 10)
  assert.equal(stored.donationListings[0].reservations.length, 1)
  assert.equal(stored.toJSON().donationListings[0].reservations, undefined)
  const requestView = await listRequests(String(recipient._id), { scope: 'outgoing' })
  assert.equal(requestView.requests[0].reservation.status, 'Active')
  assert.equal(requestView.requests[0].canReserve, false)
  const publicListing = (await browseDonations(String(thirdRecipient._id)))[0]
  assert.equal(publicListing.quantity, 10)
  assert.equal(publicListing.reservedQuantity, 4)
  assert.equal(publicListing.availableQuantity, 6)
  assert.equal((await getDonation(listingId, String(thirdRecipient._id))).availableQuantity, 6)
  assert.equal((await createRequest(String(thirdRecipient._id), {
    listingId, quantity: 7,
  }).catch((error) => error.status), 400), 400)
  await assert.rejects(editDonation(listingId, String(donor._id), { quantity: 3 }), (error) => error.status === 409)
  await assert.rejects(cancelDonation(listingId, String(donor._id)), (error) => error.status === 409)
  await assert.rejects(updateMedicineQuantity(medicine._id, String(donor._id), 9))
  await assert.rejects(deleteMedicine(medicine._id, String(donor._id)))
})

test('concurrent requests cannot double-reserve or exceed available listed quantity', async () => {
  const { medicine, listingId } = await offer()
  const first = await approvedRequest(listingId, recipient, 6)
  const second = await approvedRequest(listingId, secondRecipient, 6)
  const outcomes = await Promise.allSettled([
    reserveApprovedRequest(first._id, String(recipient._id)),
    reserveApprovedRequest(second._id, String(secondRecipient._id)),
  ])
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1)
  assert.equal(outcomes.filter((result) => result.status === 'rejected' && result.reason.status === 409).length, 1)
  const stored = await Medicine.findById(medicine._id).lean()
  const active = stored.donationListings[0].reservations.filter((item) => item.status === 'Active')
  assert.equal(active.length, 1)
  assert.equal(active.reduce((sum, item) => sum + item.quantity, 0), 6)
  const available = 10 - active.reduce((sum, item) => sum + item.quantity, 0)
  assert.equal(available, 4)

  const winningRequest = String(active[0].requestId) === String(first._id) ? first : second
  const winningUser = String(winningRequest._id) === String(first._id) ? recipient : secondRecipient
  await assert.rejects(reserveApprovedRequest(winningRequest._id, String(winningUser._id)), (error) => error.status === 409)
})

test('participants may cancel reservations, release quantity and reserve an approved request again', async () => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient, 4)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  await assert.rejects(cancelReservation(reservation._id, String(secondRecipient._id)), (error) => error.status === 403)
  const cancelled = await cancelReservation(reservation._id, String(donor._id))
  assert.equal(cancelled.status, 'Cancelled')
  assert.equal(cancelled.releaseReason, 'UserCancelled')
  assert.equal(cancelled.availableQuantity, 10)
  assert.equal(cancelled.history.at(-1).actor, 'Donor')
  assert.equal((await listRequests(String(recipient._id), { scope: 'outgoing' })).requests[0].canReserve, true)
  const retry = await reserveApprovedRequest(request._id, String(recipient._id))
  assert.equal(retry.status, 'Active')
  assert.equal(retry.availableQuantity, 6)
  assert.equal((await Medicine.findById(medicine._id)).quantity, 20)
  assert.equal((await listReservations(String(recipient._id), { scope: 'outgoing' })).total, 2)
  assert.equal((await listReservations(String(donor._id), { scope: 'incoming', status: 'Active' })).total, 1)
})

test('expired reservations release units and become persistent expired history', async () => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient, 5)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const handover = await initiateHandover(reservation._id, String(donor._id))
  await Medicine.updateOne(
    { _id: medicine._id, 'donationListings.reservations._id': reservation._id },
    { $set: { 'donationListings.$[listing].reservations.$[item].expiresAt': new Date(Date.now() - 1000) } },
    { arrayFilters: [{ 'listing._id': listingId }, { 'item._id': reservation._id }] }
  )
  assert.equal((await getDonation(listingId, String(recipient._id))).availableQuantity, 10)
  assert.equal(await expireReservationsForMedicine(String(medicine._id)), 1)
  const history = await listReservations(String(recipient._id), { scope: 'outgoing' })
  assert.equal(history.reservations[0].status, 'Expired')
  assert.equal(history.reservations[0].releaseReason, 'Expired')
  assert.equal(history.reservations[0].availableQuantity, 10)
  assert.equal(history.reservations[0].history.at(-1).action, 'Expired')
  assert.equal((await listHandovers(String(recipient._id), { scope: 'incoming' })).handovers
    .find((item) => item._id === handover.handover._id).status, 'Expired')
})

test('fresh expiry and active recall invalidate reservations and release availability', async (t) => {
  const expired = await offer()
  const expiredRequest = await approvedRequest(expired.listingId, recipient, 4)
  const expiredReservation = await reserveApprovedRequest(expiredRequest._id, String(recipient._id))
  const expiredHandover = await initiateHandover(expiredReservation._id, String(donor._id))
  await updateMedicine(expired.medicine._id, String(donor._id), {
    expiryDate: new Date(startOfDay(new Date()).getTime() - DAY_MS),
  })
  await reconcileReservationsForMedicine(String(expired.medicine._id))
  let expiredHistory = await listReservations(String(recipient._id), { scope: 'outgoing' })
  assert.equal(expiredHistory.reservations.find((item) => item._id === expiredReservation._id).status, 'Invalidated')
  assert.equal(expiredHistory.reservations.find((item) => item._id === expiredReservation._id).releaseReason, 'SafetyChanged')
  assert.equal((await listHandovers(String(recipient._id), { scope: 'incoming' })).handovers
    .find((item) => item._id === expiredHandover.handover._id).status, 'Invalidated')

  const recalled = await offer({ batchNumber: 'RECALLED-123' })
  const recalledRequest = await approvedRequest(recalled.listingId, secondRecipient, 3)
  const recalledReservation = await reserveApprovedRequest(recalledRequest._id, String(secondRecipient._id))
  const recalledHandover = await initiateHandover(recalledReservation._id, String(donor._id))
  recallRegistry.loadRecallRegistry.mock.restore()
  await saveRecall(String(admin._id), {
    reference: 'RESERVATION-RECALL-1', matchBy: 'Brand', medicineName: 'Reservation medicine',
    manufacturer: 'Reservation manufacturer', strength: '50 mg', form: 'Capsule',
    allBatches: true, batchNumbers: [], severity: 'Class I',
    reason: 'Synthetic recall fixture. Do not donate affected stock.',
    sourceName: 'Synthetic test source', sourceUrl: 'https://example.test/reservation-recall',
    noticeDate: new Date().toISOString().slice(0, 10), status: 'Active',
    changeReason: 'Synthetic reservation test notice',
  })
  await reconcileReservationsForMedicine(String(recalled.medicine._id))
  const recalledHistory = await listReservations(String(secondRecipient._id), { scope: 'outgoing' })
  const held = recalledHistory.reservations.find((item) => item._id === recalledReservation._id)
  assert.equal(held.status, 'Invalidated')
  assert.equal(held.safety.outcome, 'Ineligible')
  assert.equal(held.availableQuantity, 10)
  assert.equal((await listHandovers(String(secondRecipient._id), { scope: 'incoming' })).handovers
    .find((item) => item._id === recalledHandover.handover._id).status, 'Invalidated')

  const registryFailure = t.mock.method(recallRegistry, 'loadRecallRegistry', async () => {
    const error = new Error('Recall registry unavailable.')
    error.status = 503
    throw error
  })
  await assert.rejects(reserveApprovedRequest(recalledRequest._id, String(secondRecipient._id)),
    (error) => error.status === 503)
  registryFailure.mock.restore()
})

test('reservation endpoints require authentication, enforce participant scope and validate inputs', async (t) => {
  const { listingId } = await offer()
  const request = await approvedRequest(listingId, recipient)
  const app = express()
  app.use(express.json())
  app.use('/api/requests', requestRoutes)
  app.use('/api/donations', donationRoutes)
  app.use('/api/reservations', reservationRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api`
  const headersFor = (id) => ({
    Authorization: `Bearer ${generateAccessToken(String(id), 'USER')}`,
    'Content-Type': 'application/json',
  })
  assert.equal((await fetch(`${url}/reservations`)).status, 401)
  const headers = headersFor(recipient._id)
  const response = await fetch(`${url}/reservations`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': 'reserve-once-001' },
    body: JSON.stringify({ requestId: request._id }),
  })
  assert.equal(response.status, 201)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const reservation = await response.json()
  const replay = await fetch(`${url}/reservations`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': 'reserve-once-001' },
    body: JSON.stringify({ requestId: request._id }),
  })
  assert.equal(replay.status, 201)
  assert.equal(replay.headers.get('idempotency-replayed'), 'true')
  assert.deepEqual(await replay.json(), reservation)
  assert.equal((await fetch(`${url}/reservations`, {
    method: 'POST',
    headers: { ...headers, 'Idempotency-Key': 'reserve-once-001' },
    body: JSON.stringify({ requestId: new mongoose.Types.ObjectId() }),
  })).status, 409)
  assert.equal((await fetch(`${url}/reservations?scope=incoming`, { headers })).status, 200)
  assert.equal((await fetch(`${url}/reservations?scope=bogus`, { headers })).status, 400)
  assert.equal((await fetch(`${url}/reservations?status=Completed`, { headers })).status, 200)
  assert.equal((await fetch(`${url}/reservations?page=0`, { headers })).status, 400)
  assert.equal((await fetch(`${url}/reservations`, {
    method: 'POST', headers, body: JSON.stringify({ requestId: String(request._id), quantity: 1 }),
  })).status, 400)
  assert.equal((await fetch(`${url}/reservations`, {
    method: 'POST', headers: headersFor(thirdRecipient._id),
    body: JSON.stringify({ requestId: String(request._id) }),
  })).status, 403)
  assert.equal((await fetch(`${url}/reservations/${reservation._id}/cancel`, {
    method: 'PATCH', headers: headersFor(thirdRecipient._id),
  })).status, 403)
  assert.equal((await fetch(`${url}/reservations/${reservation._id}/cancel`, {
    method: 'PATCH', headers,
  })).status, 200)
})

test('QR handover binds participants, consumes its token once and atomically completes inventory and request', async () => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient, 4)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const issued = await initiateHandover(reservation._id, String(donor._id))
  const qr = JSON.parse(issued.qrPayload)
  const secondOffer = await offer({ batchNumber: 'OTHER-HANDOVER-123' })
  const secondRequest = await approvedRequest(secondOffer.listingId, recipient)
  const secondReservation = await reserveApprovedRequest(secondRequest._id, String(recipient._id))
  const secondHandover = await initiateHandover(secondReservation._id, String(donor._id))
  assert.equal(issued.handover.status, 'Initiated')
  assert.equal(qr.handoverId, issued.handover._id)
  assert.equal((await listHandovers(String(recipient._id), { scope: 'incoming' })).handovers[0].qrPayload, undefined)
  await assert.rejects(cancelReservation(reservation._id, String(donor._id)),
    (error) => error.status === 409)
  await assert.rejects(initiateHandover(reservation._id, String(recipient._id)),
    (error) => error.status === 403)
  await assert.rejects(scanHandoverQr(new mongoose.Types.ObjectId().toString(), qr.token, String(recipient._id)),
    (error) => error.status === 404)
  await assert.rejects(scanHandoverQr(secondHandover.handover._id, qr.token, String(recipient._id)),
    (error) => error.status === 409)
  await assert.rejects(scanHandoverQr(issued.handover._id, 'A'.repeat(43), String(recipient._id)),
    (error) => error.status === 409)

  const scanned = await scanHandoverQr(issued.handover._id, qr.token, String(recipient._id))
  assert.equal(scanned.status, 'Scanned')
  await assert.rejects(scanHandoverQr(issued.handover._id, qr.token, String(recipient._id)),
    (error) => error.status === 409)
  await assert.rejects(confirmHandover(issued.handover._id, String(recipient._id)),
    (error) => error.status === 403)
  const donorConfirmed = await confirmHandover(issued.handover._id, String(donor._id))
  assert.equal(donorConfirmed.status, 'DonorConfirmed')
  await assert.rejects(receiveHandover(issued.handover._id, String(donor._id)),
    (error) => error.status === 403)

  const completed = await receiveHandover(issued.handover._id, String(recipient._id))
  assert.equal(completed.status, 'Completed')
  assert.deepEqual(completed.history.map((item) => item.action),
    ['Initiated', 'Scanned', 'DonorConfirmed', 'Completed'])
  const storedMedicine = await Medicine.findById(medicine._id)
    .select('+donationListings.reservations.handovers.qrTokenHash').lean()
  const storedListing = storedMedicine.donationListings.find((item) => String(item._id) === String(listingId))
  const storedReservation = storedListing.reservations.find((item) => String(item._id) === reservation._id)
  assert.equal(storedMedicine.quantity, 16)
  assert.equal(storedListing.quantity, 6)
  assert.equal(storedReservation.status, 'Completed')
  assert.equal(storedReservation.handovers[0].qrTokenHash, null)
  const safeMedicine = await Medicine.findById(medicine._id).lean()
  assert.equal(safeMedicine.donationListings[0].reservations[0].handovers[0].qrTokenHash, undefined)
  const storedRequest = await MedicineRequest.findById(request._id).lean()
  assert.equal(storedRequest.status, 'Completed')
  assert.equal(storedRequest.history.at(-1).action, 'Completed')
  assert.equal(storedRequest.notifications.filter((item) => item.event === 'HandoverCompleted').length, 2)
  await receiveHandover(issued.handover._id, String(recipient._id))
  assert.equal((await Medicine.findById(medicine._id)).quantity, 16)
})

test('expired QR tokens cannot be scanned; donor refresh invalidates old token and issues a new one', async () => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const issued = await initiateHandover(reservation._id, String(donor._id))
  const firstQr = JSON.parse(issued.qrPayload)
  await Medicine.updateOne(
    { _id: medicine._id, 'donationListings.reservations.handovers._id': issued.handover._id },
    { $set: { 'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrExpiresAt': new Date(Date.now() - 1000) } },
    { arrayFilters: [
      { 'listing._id': listingId }, { 'reservation._id': reservation._id }, { 'handover._id': issued.handover._id },
    ] }
  )
  await assert.rejects(scanHandoverQr(issued.handover._id, firstQr.token, String(recipient._id)),
    (error) => error.status === 410)
  const refreshed = await refreshHandoverQr(issued.handover._id, String(donor._id))
  const nextQr = JSON.parse(refreshed.qrPayload)
  assert.notEqual(nextQr.token, firstQr.token)
  await assert.rejects(scanHandoverQr(issued.handover._id, firstQr.token, String(recipient._id)),
    (error) => error.status === 409)
  assert.equal((await scanHandoverQr(issued.handover._id, nextQr.token, String(recipient._id))).status, 'Scanned')
})

test('completing every listed unit closes the listing and preserves a zero stock total', async () => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient, 10)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const issued = await initiateHandover(reservation._id, String(donor._id))
  const qr = JSON.parse(issued.qrPayload)
  await scanHandoverQr(issued.handover._id, qr.token, String(recipient._id))
  await confirmHandover(issued.handover._id, String(donor._id))
  await receiveHandover(issued.handover._id, String(recipient._id))
  const stored = await Medicine.findById(medicine._id).lean()
  assert.equal(stored.quantity, 10)
  assert.equal(stored.donationListings[0].quantity, 0)
  assert.equal(stored.donationListings[0].status, 'Completed')
  assert.equal((await listRequests(String(recipient._id), { scope: 'outgoing' })).requests[0].status, 'Completed')
})

test('handover HTTP routes authenticate participants, reject unknown fields and complete only once', async (t) => {
  const { medicine, listingId } = await offer()
  const request = await approvedRequest(listingId, recipient)
  const reservation = await reserveApprovedRequest(request._id, String(recipient._id))
  const app = express()
  app.use(express.json())
  app.use('/api/handovers', handoverRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/handovers`
  const headersFor = (id) => ({
    Authorization: `Bearer ${generateAccessToken(String(id), 'USER')}`,
    'Content-Type': 'application/json',
  })
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, {
    method: 'POST', headers: headersFor(donor._id), body: JSON.stringify({ reservationId: reservation._id, quantity: 1 }),
  })).status, 400)
  assert.equal((await fetch(url, {
    method: 'POST', headers: headersFor(recipient._id), body: JSON.stringify({ reservationId: reservation._id }),
  })).status, 403)
  const initiatedResponse = await fetch(url, {
    method: 'POST', headers: headersFor(donor._id), body: JSON.stringify({ reservationId: reservation._id }),
  })
  assert.equal(initiatedResponse.status, 201)
  assert.equal(initiatedResponse.headers.get('cache-control'), 'no-store')
  const initiated = await initiatedResponse.json()
  const qr = JSON.parse(initiated.qrPayload)
  const foreignList = await fetch(`${url}?scope=incoming`, { headers: headersFor(thirdRecipient._id) })
  assert.equal((await foreignList.json()).total, 0)
  assert.equal((await fetch(`${url}/${initiated.handover._id}/scan`, {
    method: 'POST', headers: headersFor(thirdRecipient._id), body: JSON.stringify({ token: qr.token }),
  })).status, 404)
  assert.equal((await fetch(`${url}/${initiated.handover._id}/scan`, {
    method: 'POST', headers: headersFor(recipient._id), body: JSON.stringify({ token: qr.token }),
  })).status, 200)
  assert.equal((await fetch(`${url}/${initiated.handover._id}/confirm`, {
    method: 'POST', headers: headersFor(donor._id),
  })).status, 200)
  const received = await fetch(`${url}/${initiated.handover._id}/receive`, {
    method: 'POST', headers: headersFor(recipient._id),
  })
  assert.equal(received.status, 200)
  assert.equal((await received.json()).status, 'Completed')
  assert.equal((await fetch(`${url}/${initiated.handover._id}/scan`, {
    method: 'POST', headers: headersFor(recipient._id), body: JSON.stringify({ token: qr.token }),
  })).status, 409)
  assert.equal((await Medicine.findById(medicine._id)).quantity, 16)
})
