const assert = require('node:assert/strict')
const { before, after, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const express = require('express')
const Medicine = require('../models/Medicine')
const User = require('../models/User')
const {
  createDonation, editDonation, cancelDonation, getDonation, browseDonations, browseNearbyDonations,
} = require('../services/donationService')
const { updateMedicine, updateMedicineQuantity, deleteMedicine, getMedicineById, getMedicineStatistics } = require('../services/medicineService')
const { DAY_MS, startOfDay } = require('../utils/expiry')
const donationRoutes = require('../routes/donationRoutes')
const { errorHandler } = require('../middleware/errorHandler')
const { generateAccessToken } = require('../utils/jwtUtils')
const { reviewMedicine, revalidateMedicine } = require('../services/safetyService')
const safetyRoutes = require('../routes/safetyRoutes')
const medicineRoutes = require('../routes/medicineRoutes')
const { evaluateSafety } = require('../utils/safety')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const recallRoutes = require('../routes/recallRoutes')
const {
  saveRecall, getRecalls, getRecallHistory, getAffectedMedicines,
  getRecallNotifications, readRecallNotification, startRecallMonitor,
} = require('../services/recallService')
const { matchRecall } = require('../utils/recalls')
const { getInventoryInsights } = require('../services/insightService')
const recallRegistry = require('../services/recallRegistry')
const UserLocation = require('../models/UserLocation')
const { getLocation, saveLocation, setLocationSharing, deleteLocation } = require('../services/locationService')
const locationRoutes = require('../routes/locationRoutes')
const { findMatches, interpretMatchQuery } = require('../services/matchingService')
const matchingRoutes = require('../routes/matchingRoutes')

let database
let donor
let recipient
let admin

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-donation-tests' })
  await Promise.all([Medicine.init(), User.init(), Recall.init(), RecallNotification.init(), UserLocation.init()])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async () => {
  await Promise.all([Medicine.deleteMany({}), User.deleteMany({}), Recall.deleteMany({}), RecallNotification.deleteMany({}), UserLocation.deleteMany({})])
  donor = await User.create({
    email: 'donor@example.test', password: 'not-a-real-password',
    firstName: 'Test', lastName: 'Donor', phone: 'private-test-phone',
  })
  recipient = await User.create({ email: 'recipient@example.test', password: 'not-a-real-password' })
  admin = await User.create({ email: 'admin@example.test', password: 'not-a-real-password', role: 'ADMIN' })
})

async function stock(overrides = {}) {
  const medicine = await Medicine.create({
    userId: donor._id, name: 'Example medicine', genericName: 'Example generic',
    strength: '10 mg', form: 'Tablet', manufacturer: 'Example manufacturer',
    batchNumber: 'BATCH-123', quantity: 20,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 40 * DAY_MS),
    packagingCondition: 'Sealed', availableForDonation: true, notes: 'private inventory note',
    ...overrides,
  })
  await verify(medicine)
  return Medicine.findById(medicine._id)
}

async function verify(medicine, changes = {}) {
  const current = await Medicine.findById(medicine._id)
  return reviewMedicine(String(medicine._id), String(admin._id), {
    recall: 'Clear', restriction: 'Clear', version: current.__v,
    evidence: 'Synthetic test source and jurisdiction verification for this batch only.',
    ...changes,
  })
}

function listingData(medicine, overrides = {}) {
  return {
    medicineId: String(medicine._id), quantity: 5, description: 'Unused sealed pack',
    unusedConfirmed: true, ...overrides,
  }
}

test('create, edit, cancel, and relist preserve stock and cancelled history', async () => {
  const medicine = await stock()
  const listing = await createDonation(String(donor._id), listingData(medicine))
  assert.equal(listing.status, 'Active')
  assert.equal(listing.quantity, 5)
  assert.equal(listing.canManage, true)
  assert.equal((await Medicine.findById(medicine._id)).quantity, 20)
  await assert.rejects(createDonation(String(donor._id), listingData(medicine)),
    (error) => error.status === 409)
  const edited = await editDonation(listing._id, String(donor._id), { quantity: 8, description: 'Updated pack details' })
  assert.equal(edited.quantity, 8)
  assert.equal(edited.description, 'Updated pack details')
  const cancelled = await cancelDonation(listing._id, String(donor._id))
  assert.equal(cancelled.status, 'Cancelled')
  assert.ok(cancelled.cancelledAt)
  assert.equal((await cancelDonation(listing._id, String(donor._id))).status, 'Cancelled')
  await assert.rejects(editDonation(listing._id, String(donor._id), { quantity: 2 }),
    (error) => error.status === 409)
  const replacement = await createDonation(String(donor._id), listingData(medicine))
  assert.notEqual(replacement._id, listing._id)
  assert.equal((await browseDonations(String(donor._id), { mine: 'true', status: 'Cancelled' })).length, 1)
  assert.equal((await Medicine.findById(medicine._id)).quantity, 20)
})

test('invalid quantities, unsafe stock, missing confirmation, and foreign inventory are rejected', async () => {
  const medicine = await stock()
  for (const quantity of [0, -1, 0.5, '5', 21, null, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(createDonation(String(donor._id), listingData(medicine, { quantity })),
      (error) => error.status === 400)
  }
  await assert.rejects(createDonation(String(donor._id), listingData(medicine, { unusedConfirmed: false })),
    /Confirm/)
  await assert.rejects(createDonation(String(recipient._id), listingData(medicine)),
    (error) => error.status === 404)
  for (const overrides of [
    { packagingCondition: 'Open' }, { packagingCondition: 'Damaged' },
    { availableForDonation: false }, { quantity: 0 },
    { expiryDate: startOfDay(new Date()) },
    { expiryDate: new Date(startOfDay(new Date()).getTime() - DAY_MS) },
  ]) {
    const invalid = await stock(overrides)
    await assert.rejects(createDonation(String(donor._id), listingData(invalid)),
      (error) => error.status === 400)
  }
  assert.equal((await browseDonations(String(recipient._id))).length, 0)
})

test('public listings expose medicine and donor names, not private account or inventory data', async () => {
  const medicine = await stock()
  const listing = await createDonation(String(donor._id), listingData(medicine))
  const publicListing = await getDonation(listing._id, String(recipient._id))
  assert.equal(publicListing.donor.displayName, 'Test Donor')
  assert.equal(publicListing.medicine.name, medicine.name)
  assert.equal(publicListing.medicine.batchNumber, 'BATCH-123')
  assert.equal(publicListing.canManage, false)
  assert.equal(publicListing.inventoryQuantity, undefined)
  assert.equal(publicListing.medicine.quantity, undefined)
  for (const privateValue of ['donor@example.test', 'private-test-phone', 'not-a-real-password', 'private inventory note']) {
    assert.equal(JSON.stringify(publicListing).includes(privateValue), false)
  }
  await assert.rejects(editDonation(listing._id, String(recipient._id), { quantity: 2 }),
    (error) => error.status === 404)
  await assert.rejects(cancelDonation(listing._id, String(recipient._id)),
    (error) => error.status === 404)
  await cancelDonation(listing._id, String(donor._id))
  await assert.rejects(getDonation(listing._id, String(recipient._id)),
    (error) => error.status === 404)
})

test('browse supports literal search, form/status/window filters, and deterministic sorting', async () => {
  const first = await stock({ name: 'Alpha [pack]', form: 'Tablet',
    expiryDate: new Date(startOfDay(new Date()).getTime() + 7 * DAY_MS) })
  const second = await stock({ name: 'Beta pack', form: 'Capsule',
    expiryDate: new Date(startOfDay(new Date()).getTime() + 15 * DAY_MS) })
  await createDonation(String(donor._id), listingData(first, { quantity: 3 }))
  const beta = await createDonation(String(donor._id), listingData(second, { quantity: 9 }))
  const viewer = String(recipient._id)
  assert.equal((await browseDonations(viewer, { search: '[pack]' })).length, 1)
  assert.equal((await browseDonations(viewer, { form: 'Capsule' }))[0]._id, beta._id)
  assert.equal((await browseDonations(viewer, { expiryWithin: '7' })).length, 1)
  assert.equal((await browseDonations(viewer, { expiryWithin: '15' })).length, 2)
  assert.equal((await browseDonations(viewer, { sortBy: 'quantity' }))[0]._id, beta._id)
  assert.equal((await browseDonations(viewer, { sortBy: 'expiry' }))[0].medicine.name, 'Alpha [pack]')
  assert.equal((await browseDonations(viewer, { sortBy: 'name' }))[0].medicine.name, 'Alpha [pack]')
  assert.equal((await browseDonations(viewer, { mine: 'true' })).length, 0)
  await assert.rejects(browseDonations(viewer, { status: 'Cancelled' }), /Invalid/)
  await assert.rejects(browseDonations(viewer, { sortBy: 'unexpected' }), /Invalid/)
})

test('inventory and donor changes update listing status and remove unavailable public listings', async () => {
  const medicine = await stock()
  const owner = String(donor._id)
  const viewer = String(recipient._id)
  const listing = await createDonation(owner, listingData(medicine))
  await updateMedicine(medicine._id, owner, { packagingCondition: 'Open' })
  assert.equal((await getDonation(listing._id, owner)).status, 'Unavailable')
  assert.equal((await browseDonations(viewer)).length, 0)
  await updateMedicine(medicine._id, owner, {
    packagingCondition: 'Sealed', expiryDate: new Date(startOfDay(new Date()).getTime() - DAY_MS),
  })
  assert.equal((await getDonation(listing._id, owner)).status, 'Expired')
  await updateMedicine(medicine._id, owner, { expiryDate: new Date(startOfDay(new Date()).getTime() + 10 * DAY_MS) })
  assert.equal((await getDonation(listing._id, owner)).status, 'ReviewRequired')
  await verify(medicine)
  assert.equal((await getDonation(listing._id, owner)).status, 'Active')
  await User.updateOne({ _id: donor._id }, { $set: { status: 'suspended' } })
  assert.equal((await getDonation(listing._id, viewer)).status, 'Unavailable')
  assert.equal((await browseDonations(viewer)).length, 0)
})

test('concurrent publishing, quantity edits, and deletion cannot over-list inventory', async () => {
  const owner = String(donor._id)
  const medicine = await stock({ quantity: 10 })
  const results = await Promise.allSettled(Array.from({ length: 8 }, () =>
    createDonation(owner, listingData(medicine, { quantity: 7 }))))
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  let current = await Medicine.findById(medicine._id)
  assert.equal(current.donationListings.filter((listing) => listing.status === 'Active').length, 1)
  const listing = current.donationListings[0]
  await editDonation(String(listing._id), owner, { quantity: 3 })
  const competing = await Promise.allSettled([
    editDonation(String(listing._id), owner, { quantity: 9 }),
    updateMedicineQuantity(String(medicine._id), owner, 4),
  ])
  assert.equal(competing.filter((result) => result.status === 'fulfilled').length, 1)
  current = await Medicine.findById(medicine._id)
  assert.ok(current.donationListings[0].quantity <= current.quantity)
  await assert.rejects(deleteMedicine(String(medicine._id), owner), /Cancel the active/)
  await cancelDonation(String(listing._id), owner)
  await updateMedicineQuantity(String(medicine._id), owner, 0)
  assert.equal((await Medicine.findById(medicine._id)).quantity, 0)

  const another = await stock()
  const deletion = await Promise.allSettled([
    deleteMedicine(String(another._id), owner),
    createDonation(owner, listingData(another)),
  ])
  const published = deletion[1].status === 'fulfilled'
  assert.equal(Boolean(await Medicine.findById(another._id)), published)
})

test('legacy inventory without listing fields can be listed safely', async () => {
  const medicine = await stock()
  await Medicine.collection.updateOne({ _id: medicine._id }, { $unset: { donationListings: '' } })
  assert.equal((await createDonation(String(donor._id), listingData(medicine))).status, 'Active')
})

test('marketplace HTTP routes require auth and enforce owner-only edits and validated inputs', async (t) => {
  const app = express()
  app.use(express.json())
  app.use('/api/donations', donationRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/donations`
  assert.equal((await fetch(url)).status, 401)
  const headersFor = (id) => ({
    Authorization: `Bearer ${generateAccessToken(String(id), 'USER')}`,
    'Content-Type': 'application/json',
  })
  const medicine = await stock()
  const response = await fetch(url, {
    method: 'POST', headers: headersFor(donor._id), body: JSON.stringify(listingData(medicine)),
  })
  assert.equal(response.status, 201)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const listing = await response.json()
  const browseResponse = await fetch(`${url}?form=Tablet`, { headers: headersFor(recipient._id) })
  assert.equal(browseResponse.status, 200)
  const listings = await browseResponse.json()
  assert.equal(listings.length, 1)
  assert.equal(listings[0]._id, listing._id)
  assert.equal(listings[0].medicine.form, 'Tablet')
  assert.equal(listings[0].canManage, false)
  assert.equal((await fetch(`${url}/${listing._id}`, {
    method: 'PUT', headers: headersFor(recipient._id), body: JSON.stringify({ quantity: 2 }),
  })).status, 404)
  assert.equal((await fetch(`${url}/${listing._id}/cancel`, {
    method: 'PATCH', headers: headersFor(recipient._id),
  })).status, 404)
  assert.equal((await fetch(`${url}/${listing._id}`, {
    method: 'PUT', headers: headersFor(donor._id), body: JSON.stringify({ quantity: 21 }),
  })).status, 400)
  assert.equal((await fetch(`${url}/bad-id`, { headers: headersFor(donor._id) })).status, 400)
})

test('incomplete stock remains saveable but cannot publish, and users cannot inject safety clearances', async () => {
  const owner = String(donor._id)
  const medicine = await stock({ batchNumber: '', manufacturer: '' })
  assert.equal(medicine.toJSON().safety.outcome, 'ReviewRequired')
  await assert.rejects(createDonation(owner, listingData(medicine)), /Review required/)
  await updateMedicine(medicine._id, owner, {
    batchNumber: 'Corrected batch', manufacturer: 'Corrected manufacturer',
    safetyReview: { recall: 'Clear', restriction: 'Clear' },
    safety: { eligible: true, outcome: 'Eligible' },
  })
  await assert.rejects(createDonation(owner, listingData(medicine)), /verification/)
  await verify(medicine)
  assert.equal((await createDonation(owner, listingData(medicine))).status, 'Active')
  assert.equal(medicine.toJSON().safetyReview, undefined)
})

test('manual recall and restriction blocks immediately invalidate listings and every transaction boundary', async () => {
  const owner = String(donor._id)
  const medicine = await stock()
  const listing = await createDonation(owner, listingData(medicine))
  for (const field of ['recall', 'restriction']) {
    await verify(medicine)
    for (const stage of ['request', 'reservation', 'handover']) {
      const result = await revalidateMedicine(String(medicine._id), { quantity: 2, unusedConfirmed: true, stage })
      assert.equal(result.safety.outcome, 'Eligible')
    }
    await verify(medicine, { [field]: 'Blocked' })
    assert.equal((await getDonation(listing._id, owner)).status, 'Unavailable')
    assert.equal((await browseDonations(String(recipient._id))).length, 0)
    await assert.rejects(editDonation(listing._id, owner, { quantity: 2 }), /safety block/)
    for (const stage of ['request', 'reservation', 'handover']) {
      await assert.rejects(revalidateMedicine(String(medicine._id), {
        quantity: 2, unusedConfirmed: true, stage,
      }), /safety block/)
    }
    await updateMedicine(medicine._id, owner, { name: 'Changed label name' })
    await assert.rejects(editDonation(listing._id, owner, { quantity: 2 }), /safety block/)
  }
  await verify(medicine)
  await assert.rejects(revalidateMedicine(String(medicine._id), { stage: 'handover', unusedConfirmed: true }), /quantity/)
  await User.updateOne({ _id: donor._id }, { $set: { status: 'suspended' } })
  await assert.rejects(revalidateMedicine(String(medicine._id), {
    quantity: 2, unusedConfirmed: true, stage: 'handover',
  }), /active donor/)
  assert.equal((await cancelDonation(listing._id, owner)).status, 'Cancelled')
})

test('review-required listings leave public browse and are visible with corrective reasons to the owner', async () => {
  const owner = String(donor._id)
  const medicine = await stock()
  const listing = await createDonation(owner, listingData(medicine))
  await updateMedicine(medicine._id, owner, { batchNumber: 'NEW-BATCH' })
  const result = await getDonation(listing._id, owner)
  assert.equal(result.status, 'ReviewRequired')
  assert.ok(result.safety.reviews.some((reason) => reason.code === 'RECALL_REVIEW'))
  assert.equal((await browseDonations(String(recipient._id))).length, 0)
  assert.equal((await browseDonations(owner, { mine: 'true', status: 'ReviewRequired' })).length, 1)
  await assert.rejects(editDonation(listing._id, owner, { quantity: 2 }), /Review required/)
  await verify(medicine)
  assert.equal((await editDonation(listing._id, owner, { quantity: 2 })).status, 'Active')
})

test('safety review routes enforce current admin role, validate evidence, and reject stale inventory versions', async (t) => {
  const app = express()
  app.use(express.json())
  app.use('/api/safety', safetyRoutes)
  app.use('/api/medicines', medicineRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api`
  const headersFor = (id, role = 'USER') => ({
    Authorization: `Bearer ${generateAccessToken(String(id), role)}`, 'Content-Type': 'application/json',
  })
  assert.equal((await fetch(`${url}/safety/reviews`)).status, 401)
  assert.equal((await fetch(`${url}/safety/reviews`, { headers: headersFor(donor._id) })).status, 403)
  assert.equal((await fetch(`${url}/safety/reviews`, { headers: headersFor(donor._id, 'ADMIN') })).status, 403)
  const medicine = await stock()
  const headers = headersFor(admin._id, 'ADMIN')
  const queue = await fetch(`${url}/safety/reviews`, { headers })
  assert.equal(queue.status, 200)
  assert.equal(queue.headers.get('cache-control'), 'no-store')
  assert.equal((await queue.json()).medicines[0].safety.outcome, 'Eligible')
  assert.equal((await fetch(`${url}/safety/reviews?page=0`, { headers })).status, 400)
  const data = { recall: 'Clear', restriction: 'Clear', evidence: 'Current synthetic source and applicable policy checked.', version: medicine.__v }
  const review = (body) => fetch(`${url}/safety/reviews/${medicine._id}`, {
    method: 'PUT', headers, body: JSON.stringify(body),
  })
  assert.equal((await review({ ...data, evidence: 'ok' })).status, 400)
  assert.equal((await review({ ...data, recall: 'anything' })).status, 400)
  assert.equal((await review({ ...data, fingerprint: 'forged' })).status, 400)
  await updateMedicine(medicine._id, String(donor._id), { strength: '20 mg' })
  assert.equal((await review(data)).status, 409)
  const current = await Medicine.findById(medicine._id)
  assert.equal((await review({ ...data, version: current.__v })).status, 200)
  const ownerRecord = await fetch(`${url}/medicines/${medicine._id}`, { headers: headersFor(donor._id) })
  const record = await ownerRecord.json()
  assert.equal(record.safety.outcome, 'Eligible')
  assert.equal(record.safetyReview, undefined)
  await User.updateOne({ _id: admin._id }, { $set: { role: 'USER' } })
  assert.equal((await fetch(`${url}/safety/reviews`, { headers })).status, 403)
})

test('a concurrent admin safety block cannot leave a publicly eligible listing', async () => {
  const medicine = await stock()
  await Promise.allSettled([
    createDonation(String(donor._id), listingData(medicine)),
    verify(medicine, { recall: 'Blocked' }),
  ])
  let current = await Medicine.findById(medicine._id)
  if (current.safetyReview.recall !== 'Blocked') {
    await verify(current, { recall: 'Blocked' })
    current = await Medicine.findById(medicine._id)
  }
  assert.equal(evaluateSafety(current).outcome, 'Ineligible')
  assert.equal((await browseDonations(String(recipient._id))).length, 0)
})

function notice(overrides = {}) {
  return {
    reference: 'TEST-[NOTICE]-001', matchBy: 'Brand', medicineName: 'Example medicine',
    manufacturer: 'Example manufacturer', strength: '10 mg', form: 'Tablet',
    allBatches: false, batchNumbers: ['BATCH-123'], severity: 'Class II',
    reason: 'Synthetic quality issue. Do not donate affected stock.',
    sourceName: 'Synthetic test regulator', sourceUrl: 'https://example.test/notice',
    noticeDate: new Date().toISOString().slice(0, 10), status: 'Active',
    changeReason: 'Synthetic test notice entry', ...overrides,
  }
}

function editedNotice(recall, overrides = {}) {
  return notice({
    reference: recall.reference, version: recall.version,
    changeReason: 'Synthetic notice update', ...overrides,
  })
}

test('recall matching distinguishes batches, manufacturers, strengths, and potential label matches', () => {
  const record = notice()
  const medicine = {
    name: '  EXAMPLE   medicine ', genericName: 'Example ingredient', manufacturer: 'EXAMPLE MANUFACTURER',
    strength: '10 mg', form: 'Tablet', batchNumber: 'batch-123',
  }
  assert.equal(matchRecall(medicine, record), 'Affected')
  for (const changes of [
    { batchNumber: 'BATCH-124' }, { manufacturer: 'Other manufacturer' }, { strength: '20 mg' },
    { form: 'Capsule' }, { name: 'Different medicine' },
  ]) assert.equal(matchRecall({ ...medicine, ...changes }, record), null)
  for (const changes of [{ batchNumber: '' }, { manufacturer: 'Unknown' }, { strength: '?' }]) {
    assert.equal(matchRecall({ ...medicine, ...changes }, record), 'Potential')
  }
  assert.equal(matchRecall({ ...medicine, batchNumber: 'UNLISTED' }, {
    ...record, allBatches: true, batchNumbers: [],
  }), 'Affected')
  assert.equal(matchRecall(medicine, { ...record, matchBy: 'Generic', medicineName: 'Example ingredient' }), 'Affected')
})

test('registry recall overrides manual clearance across inventory, listings, insights and future transactions', async () => {
  const owner = String(donor._id)
  const medicine = await stock()
  const unaffected = await stock({ batchNumber: 'UNAFFECTED' })
  const listing = await createDonation(owner, listingData(medicine))
  const unaffectedListing = await createDonation(owner, listingData(unaffected))
  const recall = await saveRecall(String(admin._id), notice({ severity: 'Class III' }))
  const current = await getDonation(listing._id, owner)
  assert.equal(current.status, 'Unavailable')
  assert.equal(current.safety.recalls[0]._id, recall._id)
  assert.equal(current.safety.recalls[0].severity, 'Class III')
  assert.equal((await getDonation(unaffectedListing._id, owner)).status, 'Active')
  assert.deepEqual((await browseDonations(String(recipient._id))).map((item) => item._id), [unaffectedListing._id])
  await verify(medicine)
  assert.equal((await getDonation(listing._id, owner)).status, 'Unavailable')
  await assert.rejects(editDonation(listing._id, owner, { quantity: 2 }), /Active recall/)
  const additional = await stock()
  await assert.rejects(createDonation(owner, listingData(additional)), /Active recall/)
  for (const stage of ['request', 'reservation', 'handover']) {
    await assert.rejects(revalidateMedicine(String(medicine._id), {
      quantity: 2, unusedConfirmed: true, stage,
    }), /Active recall/)
  }
  const inventory = (await getMedicineById(String(medicine._id), owner)).toJSON()
  assert.equal(inventory.safety.outcome, 'Ineligible')
  assert.equal((await getMedicineStatistics(owner)).availableForDonation, 1)
  const insights = await getInventoryInsights(owner)
  assert.equal(insights.summary.recalledMedicines, 2)
  assert.equal(insights.recommendations[0].action.code, 'check-recall')
  const affected = await getAffectedMedicines(recall._id, String(admin._id))
  assert.equal(affected.total, 2)
  assert.equal(affected.medicines.find((item) => item.medicineId === String(medicine._id)).listings[0].restriction, 'Blocked')
  assert.equal(JSON.stringify(affected).includes('donor@example.test'), false)
  await cancelDonation(listing._id, owner)
})

test('possible recall matches hold incomplete records without falsely flagging unaffected stock', async () => {
  const owner = String(donor._id)
  const medicine = await stock({ batchNumber: '' })
  const unaffected = await stock({ batchNumber: 'UNLISTED' })
  await saveRecall(String(admin._id), notice())
  const potential = (await getMedicineById(String(medicine._id), owner)).toJSON().safety
  assert.equal(potential.outcome, 'ReviewRequired')
  assert.equal(potential.recalls[0].match, 'Potential')
  assert.equal((await getMedicineById(String(unaffected._id), owner)).toJSON().safety.outcome, 'Eligible')
  await updateMedicine(medicine._id, owner, { batchNumber: 'BATCH-123' })
  assert.equal((await getMedicineById(String(medicine._id), owner)).toJSON().safety.outcome, 'Ineligible')
})

test('recall alerts are durable, idempotent and owner-scoped; resolution preserves audit and read history', async () => {
  const owner = String(donor._id)
  const medicine = await stock()
  const recall = await saveRecall(String(admin._id), notice())
  const results = await Promise.all(Array.from({ length: 3 }, () => getRecallNotifications(owner)))
  assert.ok(results.every((result) => result.total === 1))
  const alert = results[0].notifications[0]
  assert.equal(alert.match, 'Affected')
  assert.equal(alert.userId, undefined)
  await assert.rejects(readRecallNotification(String(alert._id), String(recipient._id)), (error) => error.status === 404)
  assert.equal((await getRecallNotifications(String(recipient._id))).total, 0)
  const read = await readRecallNotification(String(alert._id), owner)
  assert.ok(read.readAt)
  assert.equal((await getRecallNotifications(owner)).unread, 0)
  await saveRecall(String(admin._id), editedNotice(recall, { status: 'Resolved' }), recall._id)
  const resolved = await getRecallNotifications(owner)
  assert.equal(resolved.total, 2)
  assert.equal(resolved.unread, 1)
  assert.ok(resolved.notifications.some((item) => item.match === 'Resolved'))
  assert.ok(resolved.notifications.find((item) => String(item._id) === String(alert._id)).readAt)
  const history = await getRecallHistory(recall._id, String(admin._id))
  assert.equal(history.length, 2)
  assert.equal(history[0].status, 'Resolved')
  assert.equal(history[1].status, 'Active')
  assert.equal(history[1].batchNumbers[0], 'BATCH-123')
  assert.equal((await getMedicineById(String(medicine._id), owner)).toJSON().safety.outcome, 'Eligible')
  await assert.rejects(getRecallHistory(recall._id, owner), (error) => error.status === 403)
})

test('new inventory receives alerts and notice edits preserve prior scope in history', async () => {
  const recall = await saveRecall(String(admin._id), notice())
  const medicine = await stock()
  assert.equal((await getRecallNotifications(String(donor._id))).total, 1)
  const updated = await saveRecall(String(admin._id), editedNotice(recall, { batchNumbers: ['OTHER-BATCH'] }), recall._id)
  assert.equal(updated.version, 1)
  assert.equal((await getRecallNotifications(String(donor._id))).notifications[0].match, 'Updated')
  assert.equal((await getMedicineById(String(medicine._id), String(donor._id))).toJSON().safety.outcome, 'Eligible')
  const revisions = await getRecallHistory(recall._id, String(admin._id))
  assert.deepEqual(revisions.map((revision) => revision.batchNumbers), [['OTHER-BATCH'], ['BATCH-123']])
  await assert.rejects(saveRecall(String(admin._id), editedNotice(recall), recall._id), (error) => error.status === 409)
})

test('recall routes enforce admin authority, reject invalid scope, and support literal search and statuses', async (t) => {
  const app = express()
  app.use(express.json())
  app.use('/api/recalls', recallRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/recalls`
  const headersFor = (id, role) => ({
    Authorization: `Bearer ${generateAccessToken(String(id), role)}`, 'Content-Type': 'application/json',
  })
  const headers = headersFor(admin._id, 'ADMIN')
  const post = (body, auth = headers) => fetch(url, { method: 'POST', headers: auth, body: JSON.stringify(body) })
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await post(notice(), headersFor(donor._id, 'USER'))).status, 403)
  assert.equal((await post(notice(), headersFor(donor._id, 'ADMIN'))).status, 403)
  for (const changes of [
    { batchNumbers: [] }, { allBatches: true }, { allBatches: 'false' }, { severity: 'Unknown' },
    { sourceUrl: 'javascript:alert(1)' }, { sourceUrl: 'https://user:password@example.test' },
    { noticeDate: '2026-02-31' }, { noticeDate: '9999-12-31' }, { manufacturer: '' },
    { status: 'Resolved' }, { history: [] },
  ]) assert.equal((await post(notice(changes))).status, 400, JSON.stringify(changes))
  const created = await post(notice())
  assert.equal(created.status, 201)
  assert.equal(created.headers.get('cache-control'), 'no-store')
  const recall = await created.json()
  assert.equal((await post(notice())).status, 409)
  assert.equal((await getRecalls({ search: '[NOTICE]' })).total, 1)
  assert.equal((await getRecalls({ search: '.*' })).total, 0)
  assert.equal((await getRecalls({ status: 'Resolved' })).total, 0)
  assert.equal((await fetch(`${url}/${recall._id}/history`, { headers: headersFor(donor._id, 'USER') })).status, 403)
  const publicResult = await (await fetch(`${url}/${recall._id}`, { headers: headersFor(donor._id, 'USER') })).json()
  assert.equal(publicResult.history, undefined)
  assert.equal(publicResult.sourceKey, undefined)
  await User.updateOne({ _id: admin._id }, { $set: { status: 'suspended' } })
  assert.equal((await fetch(`${url}/${recall._id}/affected`, { headers })).status, 403)
})

test('failed alert delivery never removes a persisted recall block and background retries are idempotent', async (t) => {
  const medicine = await stock()
  const logging = t.mock.method(console, 'error', () => {})
  const delivery = t.mock.method(RecallNotification, 'updateOne', async () => { throw new Error('Synthetic delivery failure') })
  await assert.rejects(saveRecall(String(admin._id), notice()), (error) => error.status === 503 && /was saved/.test(error.message))
  delivery.mock.restore()
  const recall = await Recall.findOne()
  assert.equal(recall.notificationsPending, true)
  assert.ok(logging.mock.callCount() > 0)
  assert.equal((await getMedicineById(String(medicine._id), String(donor._id))).toJSON().safety.outcome, 'Ineligible')
  const stop = startRecallMonitor()
  await stop()
  assert.equal((await Recall.findById(recall._id)).notificationsPending, false)
  assert.equal(await RecallNotification.countDocuments(), 1)
})

test('concurrent recall edits preserve exactly one revision and cannot silently overwrite history', async () => {
  const recall = await saveRecall(String(admin._id), notice())
  const results = await Promise.allSettled([
    saveRecall(String(admin._id), editedNotice(recall, { severity: 'Class I' }), recall._id),
    saveRecall(String(admin._id), editedNotice(recall, { reason: 'Competing synthetic correction' }), recall._id),
  ])
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  assert.equal(results.find((result) => result.status === 'rejected').reason.status, 409)
  assert.equal((await getRecallHistory(recall._id, String(admin._id))).length, 2)
})

test('registry outages fail closed at publication and transaction revalidation rather than returning an empty registry', async (t) => {
  const medicine = await stock()
  t.mock.method(recallRegistry, 'loadRecallRegistry', async () => {
    const error = new Error('Synthetic registry outage')
    error.status = 503
    throw error
  })
  await assert.rejects(createDonation(String(donor._id), listingData(medicine)), (error) => error.status === 503)
  await assert.rejects(revalidateMedicine(String(medicine._id), {
    quantity: 1, unusedConfirmed: true, stage: 'handover',
  }), (error) => error.status === 503)
  assert.equal((await Medicine.findById(medicine._id)).donationListings.length, 0)
})

test('private saved areas are rounded, versioned, and isolated from profiles and other owners', async () => {
  const owner = String(donor._id)
  assert.equal((await getLocation(owner)).location, null)
  const saved = await saveLocation(owner, {
    latitude: 12.971634, longitude: 77.594566, sharingEnabled: false, version: null,
  })
  assert.deepEqual(
    { latitude: saved.location.latitude, longitude: saved.location.longitude, sharingEnabled: saved.location.sharingEnabled },
    { latitude: 12.97, longitude: 77.59, sharingEnabled: false }
  )
  const stored = await UserLocation.findById(owner).lean()
  assert.equal(stored.latitude, 12.97)
  assert.equal(stored.longitude, 77.59)
  assert.equal((await getLocation(String(recipient._id))).location, null)
  assert.equal((await User.findById(owner).lean()).latitude, undefined)
  await assert.rejects(saveLocation(owner, {
    latitude: 0, longitude: 0, sharingEnabled: true, version: null,
  }), (error) => error.status === 409)
  const shared = await setLocationSharing(owner, { sharingEnabled: true, version: saved.location.version })
  assert.equal(shared.location.sharingEnabled, true)
  await assert.rejects(setLocationSharing(owner, { sharingEnabled: false, version: saved.location.version }),
    (error) => error.status === 409)
  await deleteLocation(owner)
  assert.equal((await getLocation(owner)).location, null)
  await assert.rejects(saveLocation(owner, {
    latitude: 0, longitude: 0, sharingEnabled: true, version: shared.location.version,
  }), (error) => error.status === 409)
  assert.equal(await UserLocation.countDocuments(), 0)
})

test('nearby discovery filters before distance rounding and never returns donor or search coordinates', async () => {
  const medicine = await stock()
  const listing = await createDonation(String(donor._id), listingData(medicine))
  const viewer = String(recipient._id)
  const query = { latitude: 0, longitude: 0, radiusKm: 10 }
  assert.equal((await browseNearbyDonations(viewer, query)).length, 0)
  const saved = await saveLocation(String(donor._id), {
    latitude: 0, longitude: 0.09, sharingEnabled: false, version: null,
  })
  assert.equal((await browseNearbyDonations(viewer, query)).length, 0)
  const shared = await setLocationSharing(String(donor._id), { sharingEnabled: true, version: saved.location.version })
  assert.equal((await browseNearbyDonations(viewer, query)).length, 0)
  const included = await browseNearbyDonations(viewer, { ...query, radiusKm: 10.01 })
  assert.equal(included.length, 1)
  assert.equal(included[0]._id, listing._id)
  assert.equal(included[0].distanceKm, 10)
  assert.equal(included[0].distanceApproximate, true)
  function assertPrivate(value) {
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      assert.equal(['latitude', 'longitude', 'coordinates', 'origin'].includes(key), false)
      assertPrivate(child)
    }
  }
  assertPrivate(included)
  assert.equal((await getLocation(viewer)).location, null)
  await setLocationSharing(String(donor._id), { sharingEnabled: false, version: shared.location.version })
  assert.equal((await browseNearbyDonations(viewer, { ...query, radiusKm: 25 })).length, 0)
  const normal = await browseDonations(viewer)
  assert.equal(normal.length, 1)
  assert.equal(normal[0].distanceKm, undefined)
  assert.equal((await getDonation(listing._id, viewer)).donor.latitude, undefined)
})

test('nearby sorting respects radius, standard filters, and safety/recall changes', async () => {
  const owner = String(donor._id)
  const first = await stock({ name: 'Farther eligible pack' })
  const second = await stock({ name: 'Nearby eligible pack', userId: recipient._id })
  const firstListing = await createDonation(owner, listingData(first))
  const secondListing = await createDonation(String(recipient._id), listingData(second))
  await saveLocation(owner, { latitude: 0, longitude: 0.2, sharingEnabled: true, version: null })
  await saveLocation(String(recipient._id), { latitude: 0, longitude: 0.05, sharingEnabled: true, version: null })
  const search = { latitude: 0, longitude: 0, radiusKm: 25 }
  const results = await browseNearbyDonations(String(admin._id), search)
  assert.deepEqual(results.map((item) => item._id), [secondListing._id, firstListing._id])
  assert.deepEqual(results.map((item) => item.distanceKm), [6, 22])
  assert.equal((await browseNearbyDonations(owner, { ...search, radiusKm: 10 })).length, 1)
  assert.equal((await browseNearbyDonations(owner, { ...search, filters: { search: 'Farther' } }))[0]._id, firstListing._id)
  assert.equal((await browseNearbyDonations(owner, { ...search, filters: { form: 'Liquid' } })).length, 0)
  await saveRecall(String(admin._id), notice({ medicineName: 'Nearby eligible pack' }))
  assert.deepEqual((await browseNearbyDonations(owner, search)).map((item) => item._id), [firstListing._id])
  await updateMedicine(first._id, owner, { packagingCondition: 'Damaged' })
  assert.equal((await browseNearbyDonations(owner, search)).length, 0)
})

test('invalid nearby origins, radii, scopes and location injection are rejected', async () => {
  const viewer = String(recipient._id)
  const valid = { latitude: 0, longitude: 0, radiusKm: 25 }
  for (const changes of [
    { latitude: null }, { latitude: '0' }, { longitude: 181 }, { latitude: 91 },
    { radiusKm: 0 }, { radiusKm: 4.99 }, { radiusKm: 500.01 }, { radiusKm: '25' },
    { filters: null }, { filters: [] }, { filters: { mine: 'true' } }, { filters: { status: 'Unavailable' } },
    { filters: { latitude: '0' } }, { userId: String(donor._id) },
  ]) await assert.rejects(browseNearbyDonations(viewer, { ...valid, ...changes }), (error) => error.status === 400)
  await assert.rejects(browseDonations(viewer, { sortBy: 'distance' }), /Choose an approximate/)
  for (const changes of [
    { latitude: '12' }, { latitude: null }, { sharingEnabled: 'true' }, { version: undefined },
    { userId: String(donor._id) }, { exactLatitude: 12.12345 },
  ]) await assert.rejects(saveLocation(viewer, {
    latitude: 0, longitude: 0, sharingEnabled: false, version: null, ...changes,
  }), (error) => error.status === 400)
  assert.equal(await UserLocation.countDocuments(), 0)
})

test('location HTTP endpoints enforce ownership, privacy revocation, and no-cache responses', async (t) => {
  const app = express()
  app.use(express.json())
  app.use('/api/location', locationRoutes)
  app.use('/api/donations', donationRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api`
  const headersFor = (id) => ({
    Authorization: `Bearer ${generateAccessToken(String(id), 'USER')}`, 'Content-Type': 'application/json',
  })
  assert.equal((await fetch(`${url}/location`)).status, 401)
  assert.equal((await fetch(`${url}/donations/nearby`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ latitude: 0, longitude: 0, radiusKm: 25 }),
  })).status, 401)
  const headers = headersFor(donor._id)
  const saved = await fetch(`${url}/location`, {
    method: 'PUT', headers, body: JSON.stringify({ latitude: 10.12345, longitude: 20.12345, sharingEnabled: true, version: null }),
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.headers.get('cache-control'), 'no-store')
  const result = await saved.json()
  assert.equal(result.location.latitude, 10.12)
  assert.equal((await (await fetch(`${url}/location`, { headers: headersFor(recipient._id) })).json()).location, null)
  await fetch(`${url}/location`, { method: 'DELETE', headers: headersFor(recipient._id) })
  assert.equal((await getLocation(String(donor._id))).location.sharingEnabled, true)
  await User.updateOne({ _id: donor._id }, { $set: { status: 'suspended' } })
  const stop = await fetch(`${url}/location/sharing`, {
    method: 'PATCH', headers, body: JSON.stringify({ sharingEnabled: false, version: result.location.version }),
  })
  assert.equal(stop.status, 200)
  const changed = await stop.json()
  assert.equal((await fetch(`${url}/location/sharing`, {
    method: 'PATCH', headers, body: JSON.stringify({ sharingEnabled: true, version: changed.location.version }),
  })).status, 403)
  assert.equal((await fetch(`${url}/location`, { method: 'DELETE', headers })).status, 200)
  assert.equal((await getLocation(String(donor._id))).location, null)
})

function matchRequirements(overrides = {}) {
  return {
    medicineName: 'Example medicine', matchBy: 'Brand', strength: '10 mg', form: 'Tablet',
    quantity: 5, minimumDaysRemaining: 1, preferNearExpiry: false, ...overrides,
  }
}

test('matching ranks exact requirements with auditable points, shelf-life preferences and no stock mutation', async () => {
  const owner = String(donor._id)
  const viewer = String(recipient._id)
  const expiry = (days) => new Date(startOfDay(new Date()).getTime() + days * DAY_MS)
  const best = await stock({ expiryDate: expiry(90) })
  const large = await stock({ expiryDate: expiry(90) })
  const urgent = await stock({ expiryDate: expiry(10) })
  const bestListing = await createDonation(owner, listingData(best))
  const largeListing = await createDonation(owner, listingData(large, { quantity: 10 }))
  const urgentListing = await createDonation(owner, listingData(urgent))
  for (const changes of [
    { name: 'Example medicine plus' }, { strength: '20 mg' }, { form: 'Capsule' }, { userId: recipient._id },
  ]) {
    const record = await stock(changes)
    await createDonation(String(record.userId), listingData(record, { description: 'Example medicine 10 mg Tablet' }))
  }
  const result = await findMatches(viewer, matchRequirements({ medicineName: ' EXAMPLE  medicine ', strength: '10mg' }))
  assert.equal(result.source, 'deterministic')
  assert.deepEqual(result.matches.map((item) => item.listing._id), [bestListing._id, largeListing._id, urgentListing._id])
  assert.equal(result.matches[0].score, 90)
  assert.equal(result.matches[0].maximumScore, 90)
  assert.equal(result.matches[1].score, 82.5)
  assert.equal(result.matches[2].score, 81.11)
  for (const [index, item] of result.matches.entries()) {
    assert.equal(item.rank, index + 1)
    assert.equal(item.score, Math.round(item.factors.reduce((sum, factor) => sum + factor.points, 0) * 100) / 100)
    assert.ok(item.factors.every((factor) => factor.reason && factor.points >= 0 && factor.points <= factor.maximum))
    assert.equal(item.trust.organizationVerification, 'NotRecorded')
    assert.equal(item.trust.reputation, 'NotAvailable')
    assert.equal(item.trust.unusedSealedConfirmed, true)
    assert.equal(item.listing.inventoryQuantity, undefined)
    assert.equal(item.listing.canManage, false)
  }
  assert.match(result.notice, /does not establish medical equivalence or recommend substitution/)
  const prioritize = await findMatches(viewer, matchRequirements({ preferNearExpiry: true }))
  assert.equal(prioritize.matches[0].listing._id, urgentListing._id)
  const minimum = await findMatches(viewer, matchRequirements({ minimumDaysRemaining: 90 }))
  assert.equal(minimum.matches.length, 2)
  assert.ok(minimum.matches.every((item) => item.daysUntilExpiry === 90))
  assert.equal((await findMatches(viewer, matchRequirements({ minimumDaysRemaining: 91 }))).matches.length, 0)
  assert.equal((await findMatches(viewer, matchRequirements({ quantity: 11 }))).matches.length, 0)
  assert.equal((await findMatches(viewer, matchRequirements({ strength: '0.01 g' }))).matches.length, 0)
  assert.equal((await findMatches(viewer, matchRequirements({ medicineName: 'Example' }))).matches.length, 0)
  assert.equal((await findMatches(viewer, matchRequirements({ medicineName: 'Example generic' }))).matches.length, 0)
  assert.equal((await findMatches(viewer, matchRequirements({ medicineName: 'Example generic', matchBy: 'Generic' }))).matches.length, 4)
  const stored = await Medicine.findById(best._id)
  assert.equal(stored.quantity, 20)
  assert.equal(stored.donationListings[0].quantity, 5)
})

test('matching freshly excludes expiry-day, damaged, unverified, cancelled, recalled and inactive donor listings', async () => {
  const owner = String(donor._id)
  const viewer = String(recipient._id)
  const records = []
  for (let index = 0; index < 6; index += 1) {
    const medicine = await stock({ batchNumber: index === 5 ? 'UNLISTED' : 'BATCH-123' })
    records.push({ medicine, listing: await createDonation(owner, listingData(medicine)) })
  }
  assert.equal((await findMatches(viewer, matchRequirements())).matches.length, 6)
  await updateMedicine(records[0].medicine._id, owner, { expiryDate: startOfDay(new Date()) })
  await updateMedicine(records[1].medicine._id, owner, { packagingCondition: 'Damaged' })
  await updateMedicine(records[2].medicine._id, owner, { batchNumber: 'NEEDS-REVIEW' })
  await cancelDonation(records[3].listing._id, owner)
  assert.equal((await findMatches(viewer, matchRequirements())).matches.length, 2)
  await saveRecall(String(admin._id), notice())
  await verify(records[4].medicine)
  assert.deepEqual((await findMatches(viewer, matchRequirements())).matches.map((item) => item.listing._id), [records[5].listing._id])
  await User.updateOne({ _id: donor._id }, { $set: { status: 'suspended' } })
  assert.equal((await findMatches(viewer, matchRequirements())).matches.length, 0)
})

test('matching respects private areas and the unrounded radius gate, exposing only coarse distance', async () => {
  const viewer = String(recipient._id)
  const first = await stock()
  const second = await stock({ userId: admin._id })
  const farther = await createDonation(String(donor._id), listingData(first))
  const nearer = await createDonation(String(admin._id), listingData(second))
  const saved = await saveLocation(String(donor._id), { latitude: 0, longitude: 0.09, sharingEnabled: false, version: null })
  await saveLocation(String(admin._id), { latitude: 0, longitude: 0.05, sharingEnabled: true, version: null })
  const criteria = matchRequirements({ nearby: { latitude: 0, longitude: 0, radiusKm: 10 } })
  assert.deepEqual((await findMatches(viewer, criteria)).matches.map((item) => item.listing._id), [nearer._id])
  await setLocationSharing(String(donor._id), { sharingEnabled: true, version: saved.location.version })
  assert.deepEqual((await findMatches(viewer, criteria)).matches.map((item) => item.listing._id), [nearer._id])
  const included = await findMatches(viewer, { ...criteria, nearby: { ...criteria.nearby, radiusKm: 10.01 } })
  assert.deepEqual(included.matches.map((item) => item.listing._id), [nearer._id, farther._id])
  assert.equal(included.matches[0].maximumScore, 100)
  assert.equal(included.matches[0].factors.find((item) => item.code === 'distance').points, 4.01)
  assert.equal(included.matches[1].listing.distanceKm, 10)
  assert.ok(included.matches.every((item) => item.trust.organizationVerification === 'NotRecorded'))
  function privateKeys(value) {
    if (!value || typeof value !== 'object') return
    for (const [key, child] of Object.entries(value)) {
      assert.equal(['latitude', 'longitude', 'origin', 'coordinates', 'userId', 'email', 'phone', 'notes', 'password', 'safetyReview'].includes(key), false)
      privateKeys(child)
    }
  }
  privateKeys(included)
  assert.equal((await getLocation(viewer)).location, null)
  assert.equal((await findMatches(viewer, matchRequirements())).matches.length, 2)
})

test('matching HTTP endpoints require auth and exact valid inputs, never accept forged trust or private origins', async (t) => {
  const medicine = await stock()
  await createDonation(String(donor._id), listingData(medicine))
  const app = express()
  app.use(express.json())
  app.use('/api/matches', matchingRoutes)
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/matches`
  const headers = { Authorization: `Bearer ${generateAccessToken(String(recipient._id), 'USER')}`, 'Content-Type': 'application/json' }
  for (const endpoint of ['search', 'interpret']) {
    assert.equal((await fetch(`${url}/${endpoint}`, { method: 'POST' })).status, 401)
  }
  const response = await fetch(`${url}/search`, { method: 'POST', headers, body: JSON.stringify(matchRequirements()) })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal((await response.json()).matches.length, 1)
  for (const changes of [
    { medicineName: '' }, { strength: '' }, { form: 'Other' }, { matchBy: 'Symptoms' },
    { quantity: 0 }, { quantity: 1.5 }, { quantity: '5' }, { minimumDaysRemaining: null },
    { minimumDaysRemaining: 0 }, { minimumDaysRemaining: 3651 }, { preferNearExpiry: 'true' },
    { trustScore: 100 }, { verifiedOrganization: true }, { nearby: { latitude: null, longitude: 0, radiusKm: 25 } },
    { nearby: { latitude: 0, longitude: 0, radiusKm: 25, userId: String(donor._id) } },
    { nearby: { latitude: 0, longitude: 0, radiusKm: 501 } },
  ]) {
    const invalid = await fetch(`${url}/search`, { method: 'POST', headers, body: JSON.stringify(matchRequirements(changes)) })
    assert.equal(invalid.status, 400, JSON.stringify(changes))
  }
  const parsed = await fetch(`${url}/interpret`, {
    method: 'POST', headers, body: JSON.stringify({ query: 'Find 5 tablets of Example medicine 10 mg', useAI: false }),
  })
  assert.equal(parsed.status, 200)
  assert.equal(parsed.headers.get('cache-control'), 'no-store')
  const data = await parsed.json()
  assert.equal(data.requiresConfirmation, true)
  assert.equal(data.matches, undefined)
  assert.deepEqual(data.criteria, { medicineName: 'Example medicine', matchBy: 'Brand', strength: '10 mg', form: 'Tablet', quantity: 5 })
  const own = await interpretMatchQuery(String(donor._id), { query: 'Find 5 tablets of Example medicine 10 mg' })
  assert.equal(own.criteria.medicineName, '')
  for (const body of [null, [], { query: '' }, { query: 'x'.repeat(501) }, { query: 'Example medicine', useAI: 'true' }, { query: 'Example medicine', userId: String(donor._id) }]) {
    const invalid = await fetch(`${url}/interpret`, { method: 'POST', headers, body: JSON.stringify(body) })
    assert.equal(invalid.status, 400)
  }
})

test('matching and filter extraction propagate recall-registry failures, never success-shaped AI fallbacks', async (t) => {
  const medicine = await stock()
  await createDonation(String(donor._id), listingData(medicine))
  t.mock.method(recallRegistry, 'loadRecallRegistry', async () => {
    const error = new Error('Recall registry unavailable.')
    error.status = 503
    throw error
  })
  await assert.rejects(findMatches(String(recipient._id), matchRequirements()), (error) => error.status === 503)
  await assert.rejects(interpretMatchQuery(String(recipient._id), {
    query: 'Find 5 tablets of Example medicine 10 mg', useAI: true,
  }), (error) => error.status === 503)
})
