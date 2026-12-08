const assert = require('node:assert/strict')
const { after, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { createApp } = require('../app')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Notification = require('../models/Notification')
const RecallNotification = require('../models/RecallNotification')
const User = require('../models/User')
const {
  getNotifications, markNotificationRead, markAllNotificationsRead,
  updateNotificationPreferences,
} = require('../services/notificationService')
const { DAY_MS, startOfDay } = require('../utils/expiry')
const { generateAccessToken } = require('../utils/jwtUtils')

let database
let donor
let recipient

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-notification-tests' })
  await Promise.all([
    Medicine.init(), MedicineRequest.init(), Notification.init(),
    RecallNotification.init(), User.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async () => {
  await Promise.all([
    Medicine.deleteMany({}), MedicineRequest.deleteMany({}), Notification.deleteMany({}),
    RecallNotification.deleteMany({}), User.deleteMany({}),
  ])
  donor = await User.create({
    email: 'notifications-donor@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Donor',
  })
  recipient = await User.create({
    email: 'notifications-recipient@example.test', password: 'synthetic-only',
  })
})

function medicineData(overrides = {}) {
  return {
    userId: donor._id,
    name: 'Test medicine',
    quantity: 8,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed',
    ...overrides,
  }
}

test('notification sync consolidates activity, avoids duplicates and isolates recipients', async () => {
  const listingId = new mongoose.Types.ObjectId()
  const reservationId = new mongoose.Types.ObjectId()
  const requestId = new mongoose.Types.ObjectId()
  const now = new Date()
  const medicine = await Medicine.create(medicineData({
    donationListings: [{
      _id: listingId, quantity: 4, status: 'Active', unusedConfirmed: true,
      reservations: [{
        _id: reservationId, requestId, requesterId: recipient._id, quantity: 1,
        status: 'Completed', expiresAt: new Date(now.getTime() + DAY_MS),
        createdAt: now, endedAt: now, releaseReason: 'TransferCompleted',
        history: [
          { action: 'Reserved', status: 'Active', actorType: 'Recipient', createdAt: now },
          { action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: now },
        ],
        handovers: [{
          status: 'Completed', qrExpiresAt: now, initiatedAt: now,
          expiresAt: new Date(now.getTime() + DAY_MS), completedAt: now,
          history: [
            { action: 'Scanned', status: 'Scanned', actorType: 'Recipient', createdAt: now },
            { action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: now },
          ],
        }],
      }],
    }],
  }))
  const request = await MedicineRequest.create({
    _id: requestId, listingId, medicineId: medicine._id, requesterId: recipient._id,
    donorId: donor._id, medicine: { name: medicine.name, expiryDate: medicine.expiryDate },
    quantity: 1, history: [{ action: 'Submitted', status: 'Pending', actorId: recipient._id, createdAt: now }],
    notifications: [
      { recipientId: donor._id, event: 'Received', message: 'A new request was received.', createdAt: now },
      { recipientId: donor._id, event: 'HandoverCompleted', message: 'The handover is complete.', createdAt: now },
    ],
  })

  const first = await getNotifications(String(donor._id))
  const second = await getNotifications(String(donor._id))
  assert.equal(first.total, second.total)
  assert.ok(first.notifications.some((item) => item.category === 'donation'))
  assert.ok(first.notifications.some((item) => item.category === 'reservation'))
  assert.ok(first.notifications.some((item) => item.type === 'RequestReceived'))
  assert.ok(first.notifications.some((item) => item.type === 'HandoverScanned'))
  assert.equal(first.notifications.filter((item) => item.type === 'HandoverCompleted').length, 1)

  const requestAlert = first.notifications.find((item) => item.type === 'RequestReceived')
  await markNotificationRead(requestAlert._id, String(donor._id))
  const savedRequest = await MedicineRequest.findById(request._id).lean()
  assert.ok(savedRequest.notifications.find((item) => item.event === 'Received').readAt)
  await assert.rejects(
    markNotificationRead(requestAlert._id, String(recipient._id)),
    (error) => error.status === 404
  )
  await markAllNotificationsRead(String(donor._id))
  const savedAfterReadAll = await MedicineRequest.findById(request._id).lean()
  assert.ok(savedAfterReadAll.notifications.every((item) => item.readAt))

  const recipientNotifications = await getNotifications(String(recipient._id))
  assert.equal(recipientNotifications.total, 0)
})

test('expiry and recall source read state follows unified read actions', async () => {
  const medicine = await Medicine.create(medicineData({
    expiryDate: new Date(startOfDay(new Date()).getTime() + 5 * DAY_MS),
  }))
  const recallId = new mongoose.Types.ObjectId()
  const recallAlert = await RecallNotification.create({
    userId: donor._id, medicineId: medicine._id, recallId, revision: 0,
    medicineName: medicine.name, batchNumber: 'BATCH-1',
    match: 'Affected', severity: 'Class II', reference: 'TEST-RECALL',
  })

  const result = await getNotifications(String(donor._id))
  const expiryAlert = result.notifications.find((item) => item.category === 'expiry')
  const unifiedRecallAlert = result.notifications.find((item) => item.category === 'recall')
  assert.ok(expiryAlert)
  assert.ok(unifiedRecallAlert)

  await markNotificationRead(expiryAlert._id, String(donor._id))
  await markNotificationRead(unifiedRecallAlert._id, String(donor._id))
  assert.ok((await RecallNotification.findById(recallAlert._id)).readAt)
  assert.equal(result.unread, 2)

  const refreshed = await getNotifications(String(donor._id))
  assert.equal(refreshed.unread, 0)
})

test('category preferences are validated and suppress or resume source notifications', async () => {
  await updateNotificationPreferences(String(donor._id), { donation: false })
  await assert.rejects(
    updateNotificationPreferences(String(donor._id), { donation: 'false' }),
    (error) => error.status === 400
  )
  await assert.rejects(
    updateNotificationPreferences(String(donor._id), { email: true }),
    (error) => error.status === 400
  )

  await Medicine.create(medicineData({
    donationListings: [{
      quantity: 2, status: 'Active', unusedConfirmed: true, reservations: [],
    }],
  }))
  const hidden = await getNotifications(String(donor._id))
  assert.equal(hidden.notifications.some((item) => item.category === 'donation'), false)

  await updateNotificationPreferences(String(donor._id), { donation: true })
  const visible = await getNotifications(String(donor._id))
  assert.equal(visible.notifications.filter((item) => item.category === 'donation').length, 1)

  await markAllNotificationsRead(String(donor._id))
  assert.equal((await getNotifications(String(donor._id))).unread, 0)
})

test('notification persistence failures are returned and source events can be retried', async (t) => {
  await Medicine.create(medicineData({
    donationListings: [{
      quantity: 2, status: 'Active', unusedConfirmed: true, reservations: [],
    }],
  }))
  const originalUpdateOne = Notification.updateOne.bind(Notification)
  let shouldFail = true
  t.mock.method(Notification, 'updateOne', (...args) => {
    if (shouldFail) {
      shouldFail = false
      return Promise.reject(new Error('notification store unavailable'))
    }
    return originalUpdateOne(...args)
  })

  await assert.rejects(
    getNotifications(String(donor._id)),
    /notification store unavailable/
  )
  const retry = await getNotifications(String(donor._id))
  assert.ok(retry.notifications.some((item) => item.category === 'donation'))
})

test('notification HTTP endpoints require authentication and reject unsupported preference fields', async () => {
  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/notifications`
  const token = generateAccessToken(String(donor._id), donor.role)
  try {
    const unauthenticated = await fetch(`${baseUrl}/unread-count`)
    assert.equal(unauthenticated.status, 401)

    const preferences = await fetch(`${baseUrl}/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(preferences.status, 200)
    assert.equal((await preferences.json()).emailAvailable, false)

    const invalidPreference = await fetch(`${baseUrl}/preferences`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: true }),
    })
    assert.equal(invalidPreference.status, 400)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
})
