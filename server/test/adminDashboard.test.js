const assert = require('node:assert/strict')
const { after, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { createApp } = require('../app')
const AbuseReport = require('../models/AbuseReport')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const Recall = require('../models/Recall')
const Review = require('../models/Review')
const TrustEvent = require('../models/TrustEvent')
const User = require('../models/User')
const adminDashboardService = require('../services/adminDashboardService')
const backgroundJobMonitor = require('../services/backgroundJobMonitor')
const { generateAccessToken } = require('../utils/jwtUtils')
const { DAY_MS, startOfDay } = require('../utils/expiry')

let database
let admin
let user

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-admin-dashboard-tests' })
  await Promise.all([
    AbuseReport.init(), Medicine.init(), MedicineRequest.init(), Organization.init(),
    Recall.init(), Review.init(), TrustEvent.init(), User.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async () => {
  await Promise.all([
    AbuseReport.deleteMany({}), Medicine.deleteMany({}), MedicineRequest.deleteMany({}),
    Organization.deleteMany({}), Recall.deleteMany({}), Review.deleteMany({}),
    TrustEvent.deleteMany({}), User.deleteMany({}),
  ])
  admin = await User.create({ email: 'admin-dashboard@example.test', password: 'synthetic-only', role: 'ADMIN' })
  user = await User.create({ email: 'dashboard-user@example.test', password: 'synthetic-only' })
})

test('overview reports platform counts and requires a current admin account', async () => {
  const now = new Date()
  await User.create({ email: 'suspended-dashboard@example.test', password: 'synthetic-only', status: 'suspended' })
  await Medicine.create({
    userId: user._id, name: 'Expired synthetic stock', quantity: 4,
    expiryDate: new Date(startOfDay(now).getTime() - DAY_MS),
  })
  await Medicine.create({
    userId: user._id, name: 'Soon-expiring synthetic stock', quantity: 6,
    expiryDate: new Date(startOfDay(now).getTime() + 10 * DAY_MS),
  })
  await MedicineRequest.create({
    listingId: new mongoose.Types.ObjectId(),
    medicineId: new mongoose.Types.ObjectId(),
    requesterId: user._id, donorId: admin._id,
    medicine: { name: 'Synthetic request', expiryDate: new Date(now.getTime() + DAY_MS) },
    quantity: 2, status: 'Pending',
    history: [{ action: 'Submitted', status: 'Pending', actorId: user._id, createdAt: now }],
  })
  await TrustEvent.create({
    eventType: 'ReportSubmitted', severity: 'Info', actorId: user._id, subjectUserId: admin._id,
    summary: 'Synthetic event for admin dashboard statistics.',
    dedupeKey: 'admin-dashboard:test-event',
  })

  const overview = await adminDashboardService.getOverview(String(admin._id))
  assert.equal(overview.platform.users.total, 3)
  assert.equal(overview.platform.users.active, 2)
  assert.equal(overview.platform.users.suspended, 1)
  assert.equal(overview.platform.inventory.medicines, 2)
  assert.equal(overview.platform.inventory.units, 10)
  assert.equal(overview.platform.inventory.expired, 1)
  assert.equal(overview.platform.inventory.expiringWithin30Days, 1)
  assert.equal(overview.platform.requests.Pending, 1)
  assert.equal(overview.platform.trustEvents, 1)
  assert.equal(overview.system.database, 'connected')
  assert.ok(Array.isArray(overview.system.backgroundJobs))
  await assert.rejects(adminDashboardService.getOverview(String(user._id)), (error) => error.status === 403)
})

test('audit explorer searches and filters multiple audit event sources', async () => {
  const now = new Date()
  admin.moderationHistory.push({
    action: 'Flagged', actorId: admin._id, reason: 'Synthetic account review reason.',
    createdAt: now,
  })
  await admin.save()
  await TrustEvent.create({
    eventType: 'AccountSuspended', severity: 'Warning', actorId: admin._id, subjectUserId: user._id,
    summary: 'Synthetic administrative suspension event.',
    dedupeKey: 'admin-dashboard:audit-event',
  })

  const all = await adminDashboardService.listAuditLogs(String(admin._id), { page: '1' })
  assert.equal(all.total, 2)
  assert.deepEqual(new Set(all.entries.map((entry) => entry.entityType)), new Set(['Account', 'TrustEvent']))
  const filtered = await adminDashboardService.listAuditLogs(String(admin._id), {
    page: '1', entityType: 'Account', search: 'synthetic account review',
  })
  assert.equal(filtered.total, 1)
  assert.equal(filtered.entries[0].action, 'Flagged')
  assert.equal(filtered.entries[0].actorId, String(admin._id))
  await assert.rejects(
    adminDashboardService.listAuditLogs(String(user._id), { page: '1' }),
    (error) => error.status === 403
  )
  await assert.rejects(
    adminDashboardService.listAuditLogs(String(admin._id), { page: '1', unknown: 'field' }),
    (error) => error.status === 400
  )
})

test('admin dashboard endpoints block non-admin users and return no-store responses', async (t) => {
  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`
  const headers = (account) => ({ Authorization: `Bearer ${generateAccessToken(String(account._id), account.role)}` })
  assert.equal((await fetch(`${baseUrl}/overview`)).status, 401)
  assert.equal((await fetch(`${baseUrl}/overview`, { headers: headers(user) })).status, 403)
  const response = await fetch(`${baseUrl}/overview`, { headers: headers(admin) })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal((await response.json()).platform.users.total, 2)
})

test('background monitor status records last success and sanitized failures', async () => {
  const name = 'admin-dashboard-test-job'
  backgroundJobMonitor.registerJob(name, 60000)
  await backgroundJobMonitor.runJob(name, async () => 'ok')
  let job = backgroundJobMonitor.getBackgroundJobStatus().find((item) => item.name === name)
  assert.equal(job.status, 'running')
  assert.equal(job.running, false)
  assert.ok(job.lastStartedAt)
  assert.ok(job.lastCompletedAt)
  await assert.rejects(backgroundJobMonitor.runJob(name, async () => {
    const error = new Error('Database connection string must not appear in admin status.')
    error.name = 'SyntheticJobError'
    throw error
  }))
  job = backgroundJobMonitor.getBackgroundJobStatus().find((item) => item.name === name)
  assert.equal(job.lastError, 'SyntheticJobError')
  assert.notEqual(job.lastError.includes('connection string'), true)
  backgroundJobMonitor.stopJob(name)
  assert.equal(backgroundJobMonitor.getBackgroundJobStatus().find((item) => item.name === name).status, 'stopped')
})
