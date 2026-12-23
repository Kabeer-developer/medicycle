const assert = require('node:assert/strict')
const { test, beforeEach } = require('node:test')
const express = require('express')
const Medicine = require('../models/Medicine')
const ExpiryReminder = require('../models/ExpiryReminder')
const { DAY_MS, getExpiryInfo, expiryRanges } = require('../utils/expiry')
const {
  syncMedicineReminders, monitorExpiry, getExpiryDashboard, startExpiryMonitor,
} = require('../services/expiryService')
const { addMedicine, updateMedicine, getMedicines } = require('../services/medicineService')
const { generateAccessToken } = require('../utils/jwtUtils')
const expiryRoutes = require('../routes/expiryRoutes')
const medicineRoutes = require('../routes/medicineRoutes')
const { errorHandler } = require('../middleware/errorHandler')
const recallRegistry = require('../services/recallRegistry')
beforeEach((t) => t.mock.method(recallRegistry, 'loadRecallRegistry', async () => []))

const now = new Date('2026-03-01T23:59:59Z')
const userId = '507f1f77bcf86cd799439011'
const otherUserId = '507f1f77bcf86cd799439012'
const medicineId = '507f1f77bcf86cd799439013'
const dateInDays = (days) => new Date(Date.UTC(2026, 2, 1) + days * DAY_MS)
const medicineAt = (days) => ({
  _id: medicineId, userId, name: 'Example', quantity: 2,
  expiryDate: dateInDays(days), packagingCondition: 'Sealed',
})

test('adding medicine rejects zero quantity but existing stock can be updated to zero', async (t) => {
  const save = t.mock.method(Medicine.prototype, 'save', async function () {
    await this.validate()
    return this
  })
  const medicine = new Medicine(medicineAt(31))
  t.mock.method(Medicine, 'findOne', async () => medicine)
  const app = express()
  app.use(express.json())
  app.use('/api/medicines', medicineRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/medicines`
  const headers = { Authorization: `Bearer ${generateAccessToken(userId, 'user')}`, 'Content-Type': 'application/json' }

  for (const quantity of [0, '0']) {
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ ...medicineAt(31), quantity }) })
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, /greater than zero/)
  }
  assert.equal(save.mock.callCount(), 0)
  const response = await fetch(`${url}/${medicineId}`, {
    method: 'PUT', headers, body: JSON.stringify({ quantity: 0 }),
  })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).quantity, 0)
})

test('expiry windows use whole UTC days, include today, and cross month/leap boundaries', () => {
  for (const [days, status, threshold] of [
    [31, 'Available', null], [30, 'Expiring', 30], [16, 'Expiring', 30],
    [15, 'Expiring', 15], [8, 'Expiring', 15], [7, 'Expiring', 7],
    [0, 'Expiring', 7], [-1, 'Expired', 0],
  ]) {
    const info = getExpiryInfo(medicineAt(days), now)
    assert.equal(info.daysUntilExpiry, days)
    assert.equal(info.status, status)
    assert.equal(info.reminderThreshold, threshold)
  }
  assert.equal(getExpiryInfo({ expiryDate: '2028-03-01' }, '2028-02-28').daysUntilExpiry, 2)
  assert.equal(getExpiryInfo({ expiryDate: '2026-03-09' }, '2026-03-08T23:00:00Z').daysUntilExpiry, 1)
  assert.throws(() => getExpiryInfo({ expiryDate: 'invalid' }), /Invalid expiry date/)
  assert.throws(() => getExpiryInfo({}), /Invalid expiry date/)
  assert.match(getExpiryInfo(medicineAt(-1), now).recommendation, /Do not use or donate/)
  assert.match(getExpiryInfo({ ...medicineAt(20), packagingCondition: 'Damaged' }, now).recommendation, /damaged/)
})

test('model saves and JSON recompute expiry after manual/scanner additions and date edits', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  t.mock.method(Medicine.prototype, 'save', async function () {
    await this.validate()
    return this
  })
  const medicine = await addMedicine(userId, {
    ...medicineAt(-1), userId: otherUserId, status: 'Available',
  })
  assert.equal(String(medicine.userId), userId)
  assert.equal(medicine.status, 'Expired')
  t.mock.method(Medicine, 'findOne', async () => medicine)
  await updateMedicine(medicine._id, userId, {
    expiryDate: dateInDays(31), status: 'Expired', userId: otherUserId,
  })
  assert.equal(medicine.status, 'Available')
  assert.equal(String(medicine.userId), userId)
  medicine.status = 'Expired'
  assert.equal(medicine.toJSON().status, 'Available')
  t.mock.timers.tick(32 * DAY_MS)
  assert.equal(medicine.toJSON().status, 'Expired')
})

test('each reminder window is upserted once, preserves read state, and resets after date edits', async (t) => {
  const records = new Map()
  t.mock.method(ExpiryReminder, 'deleteMany', async (query) => {
    for (const [key, record] of records) {
      if (!query.expiryDate || record.expiryDate.getTime() !== query.expiryDate.$ne.getTime()) {
        records.delete(key)
      }
    }
  })
  t.mock.method(ExpiryReminder, 'updateOne', async (key, update, options) => {
    assert.equal(key.userId, userId)
    assert.equal(options.upsert, true)
    const id = `${key.expiryDate.toISOString()}:${key.threshold}`
    if (!records.has(id)) records.set(id, { ...update.$setOnInsert, readAt: null })
    if (update.$set) Object.assign(records.get(id), update.$set)
  })
  const medicine = medicineAt(30)
  await syncMedicineReminders(medicine, now)
  const first = [...records.values()][0]
  first.readAt = now
  await syncMedicineReminders(medicine, now)
  assert.equal(records.size, 1)
  assert.equal(first.readAt, now)
  await syncMedicineReminders(medicine, new Date(now.getTime() + 15 * DAY_MS))
  await syncMedicineReminders(medicine, new Date(now.getTime() + 23 * DAY_MS))
  await syncMedicineReminders(medicine, new Date(now.getTime() + 31 * DAY_MS))
  assert.deepEqual([...records.values()].map((item) => item.threshold), [30, 15, 7, 0])
  medicine.expiryDate = dateInDays(40)
  await syncMedicineReminders(medicine, now)
  assert.equal(records.size, 0)
  medicine.expiryDate = dateInDays(5)
  await syncMedicineReminders(medicine, now)
  assert.deepEqual([...records.values()].map((item) => item.threshold), [7])
  medicine.quantity = 0
  await syncMedicineReminders(medicine, now)
  assert.equal(records.size, 0)
})

test('monitor persists current classifications with user scope and the same query boundaries', async (t) => {
  const updates = []
  t.mock.method(Medicine, 'updateMany', async (query, update) => { updates.push({ query, update }) })
  t.mock.method(Medicine, 'find', (query) => {
    assert.deepEqual(query, { userId })
    return { async *cursor() {} }
  })
  await monitorExpiry(userId, now)
  const ranges = expiryRanges(now)
  assert.equal(updates.length, 3)
  for (const { query, update } of updates) {
    assert.equal(query.userId, userId)
    assert.deepEqual(query.expiryDate, ranges[update.$set.status])
  }
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  let filter
  t.mock.method(Medicine, 'find', (query) => ({
    sort(sort) { filter = { query, sort }; return [] },
  }))
  await getMedicines(userId, { status: 'Expired', sortBy: 'expiry-desc' })
  assert.deepEqual(filter, {
    query: { userId, expiryDate: ranges.Expired }, sort: { expiryDate: -1, name: 1 },
  })
})

test('expiry dashboard returns current counts and excludes stale/deleted medicine reminders', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() })
  const medicines = [-1, 0, 7, 15, 30, 31].map((days, index) => new Medicine({
    ...medicineAt(days), _id: `507f1f77bcf86cd79943902${index}`, status: 'Available',
  }))
  t.mock.method(Medicine, 'updateMany', async () => ({}))
  t.mock.method(ExpiryReminder, 'deleteMany', async () => ({}))
  t.mock.method(ExpiryReminder, 'updateOne', async () => ({}))
  t.mock.method(Medicine, 'find', () => ({
    async *cursor() { yield* medicines },
    sort() { return Promise.resolve(medicines) },
  }))
  const valid = {
    medicineId: medicines[0]._id, expiryDate: medicines[0].expiryDate, threshold: 0,
  }
  t.mock.method(ExpiryReminder, 'find', (query) => {
    assert.deepEqual(query, { userId })
    return { sort: () => ({ lean: async () => [
      valid, { ...valid, expiryDate: dateInDays(-5) }, { ...valid, medicineId },
    ] }) }
  })
  const result = await getExpiryDashboard(userId)
  assert.deepEqual(result.summary, {
    total: 6, safe: 1, expiring: 4, expired: 1,
    within7Days: 2, within15Days: 3, within30Days: 4,
  })
  assert.equal(result.reminders.length, 1)
  assert.equal(result.medicines[0].status, 'Expired')
})

test('background monitor runs at startup and hourly, and stops on shutdown', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const update = t.mock.method(Medicine, 'updateMany', async () => ({}))
  t.mock.method(Medicine, 'find', () => ({ async *cursor() {} }))
  const stop = startExpiryMonitor()
  t.after(stop)
  await new Promise(setImmediate)
  assert.equal(update.mock.callCount(), 3)
  t.mock.timers.tick(60 * 60 * 1000)
  await new Promise(setImmediate)
  assert.equal(update.mock.callCount(), 6)
  await stop()
  t.mock.timers.tick(60 * 60 * 1000)
  await new Promise(setImmediate)
  assert.equal(update.mock.callCount(), 6)
})

test('reminder actions require authentication and cannot read another user reminder', async (t) => {
  const reminderId = '507f1f77bcf86cd799439099'
  t.mock.method(ExpiryReminder, 'findOneAndUpdate', async (query, update) =>
    query._id === reminderId && query.userId === userId
      ? { _id: reminderId, readAt: update.$set.readAt } : null)
  const app = express()
  app.use('/api/expiry', expiryRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/expiry/reminders/${reminderId}/read`
  assert.equal((await fetch(url, { method: 'PATCH' })).status, 401)
  const patchAs = (id) => fetch(url, {
    method: 'PATCH', headers: { Authorization: `Bearer ${generateAccessToken(id, 'user')}` },
  })
  assert.equal((await patchAs(otherUserId)).status, 404)
  const response = await patchAs(userId)
  assert.equal(response.status, 200)
  assert.ok((await response.json()).readAt)
})
