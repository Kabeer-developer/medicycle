const assert = require('node:assert/strict')
const { after, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { createApp } = require('../app')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const Recall = require('../models/Recall')
const User = require('../models/User')
const { createDonation } = require('../services/donationService')
const impactService = require('../services/impactService')
const { reviewMedicine } = require('../services/safetyService')
const { generateAccessToken } = require('../utils/jwtUtils')
const { DAY_MS, startOfDay } = require('../utils/expiry')

let database
let donor
let recipient
let unrelated
let admin
let organization

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-impact-tests' })
  await Promise.all([
    Medicine.init(), MedicineRequest.init(), Organization.init(), Recall.init(), User.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async () => {
  await Promise.all([
    Medicine.deleteMany({}), MedicineRequest.deleteMany({}), Organization.deleteMany({}),
    Recall.deleteMany({}), User.deleteMany({}),
  ])
  donor = await User.create({ email: 'impact-donor@example.test', password: 'synthetic-only' })
  recipient = await User.create({ email: 'impact-recipient@example.test', password: 'synthetic-only' })
  unrelated = await User.create({ email: 'impact-unrelated@example.test', password: 'synthetic-only' })
  admin = await User.create({ email: 'impact-admin@example.test', password: 'synthetic-only', role: 'ADMIN' })
})

async function createCompletedTransfer({
  donorId, recipientId, quantity, completedAt, organizationId = null,
  status = 'Completed', hasCompletionTime = true,
}) {
  const completed = status === 'Completed'
  return Medicine.create({
    userId: donorId,
    name: 'Synthetic impact medicine',
    genericName: 'Synthetic generic',
    strength: '10 mg',
    form: 'Tablet',
    manufacturer: 'Synthetic manufacturer',
    batchNumber: 'IMPACT-123',
    quantity: 0,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed',
    availableForDonation: false,
    donationListings: [{
      quantity: 0,
      organizationId,
      description: 'Synthetic impact fixture.',
      status: 'Completed',
      unusedConfirmed: true,
      reservations: [{
        requestId: new mongoose.Types.ObjectId(),
        requesterId: recipientId,
        quantity,
        status: completed ? 'Completed' : 'Active',
        expiresAt: new Date(completedAt.getTime() + DAY_MS),
        createdAt: new Date(completedAt.getTime() - DAY_MS),
        endedAt: completed ? completedAt : null,
        releaseReason: completed ? 'TransferCompleted' : null,
        history: completed ? [{
          action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: completedAt,
        }] : [{
          action: 'Reserved', status: 'Active', actorType: 'Recipient', createdAt: completedAt,
        }],
        handovers: [{
          status,
          qrExpiresAt: completedAt,
          initiatedAt: new Date(completedAt.getTime() - 60000),
          expiresAt: new Date(completedAt.getTime() + DAY_MS),
          donorConfirmedAt: completed ? new Date(completedAt.getTime() - 30000) : null,
          completedAt: completed && hasCompletionTime ? completedAt : null,
          history: completed ? [{
            action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: completedAt,
          }] : [{
            action: 'Initiated', status: 'Initiated', actorType: 'Donor', createdAt: completedAt,
          }],
        }],
      }],
    }],
  })
}

async function createEligibleListing({ quantity, organizationId = null }) {
  const medicine = await Medicine.create({
    userId: donor._id,
    name: 'Synthetic eligible listing',
    genericName: 'Synthetic generic',
    strength: '10 mg',
    form: 'Tablet',
    manufacturer: 'Synthetic manufacturer',
    batchNumber: `SUPPLY-${Math.random().toString(16).slice(2, 8)}`,
    quantity: quantity + 2,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed',
    availableForDonation: true,
  })
  const current = await Medicine.findById(medicine._id)
  await reviewMedicine(String(medicine._id), String(admin._id), {
    recall: 'Clear',
    restriction: 'Clear',
    version: current.__v,
    evidence: 'Synthetic verified recall and restriction checks for this batch.',
  })
  if (organizationId) {
    organization.inventoryMedicineIds.push(medicine._id)
    await organization.save()
  }
  const listing = await createDonation(String(donor._id), {
    medicineId: String(medicine._id),
    quantity,
    description: 'Synthetic available stock.',
    unusedConfirmed: true,
    ...(organizationId ? { organizationId: String(organizationId) } : {}),
  })
  return { medicine, listing }
}

async function createPendingRequest(listing, medicine, quantity) {
  return MedicineRequest.create({
    listingId: listing._id,
    medicineId: medicine._id,
    requesterId: recipient._id,
    donorId: donor._id,
    medicine: {
      name: medicine.name,
      genericName: medicine.genericName,
      strength: medicine.strength,
      form: medicine.form,
      expiryDate: medicine.expiryDate,
    },
    quantity,
    details: 'Synthetic pending request for analytics.',
    status: 'Pending',
    history: [{ action: 'Submitted', status: 'Pending', actorId: recipient._id, createdAt: new Date() }],
  })
}

test('personal, organization, and platform impact count completed handovers only', async () => {
  organization = await Organization.create({
    ownerId: donor._id,
    name: 'Synthetic Impact Organization',
    type: 'NGO',
    registrationNumber: 'IMPACT-ORG-1',
    contactEmail: 'synthetic-org@example.test',
    address: { city: 'Test City', country: 'India' },
    status: 'Active',
    verificationStatus: 'Verified',
    history: [{ action: 'Registered', actorId: donor._id, createdAt: new Date() }],
  })
  const now = new Date()
  const thisMonth = new Date(now.getTime() - DAY_MS)
  const previousMonth = new Date(now.getTime() - 40 * DAY_MS)
  await createCompletedTransfer({
    donorId: donor._id, recipientId: recipient._id, quantity: 3,
    completedAt: thisMonth, organizationId: organization._id,
  })
  await createCompletedTransfer({
    donorId: donor._id, recipientId: unrelated._id, quantity: 2, completedAt: previousMonth,
  })
  await createCompletedTransfer({
    donorId: unrelated._id, recipientId: recipient._id, quantity: 100, completedAt: thisMonth,
  })
  await createCompletedTransfer({
    donorId: donor._id, recipientId: recipient._id, quantity: 500, completedAt: thisMonth, status: 'DonorConfirmed',
  })
  await createCompletedTransfer({
    donorId: donor._id, recipientId: recipient._id, quantity: 900, completedAt: thisMonth,
    hasCompletionTime: false,
  })
  await createCompletedTransfer({
    donorId: donor._id, recipientId: recipient._id, quantity: 700,
    completedAt: new Date(now.getTime() + DAY_MS),
  })

  const [personal, received, organizationImpact, platform] = await Promise.all([
    impactService.getPersonalImpact(String(donor._id)),
    impactService.getPersonalImpact(String(recipient._id)),
    impactService.getOrganizationImpact(String(donor._id)),
    impactService.getPlatformImpact(String(unrelated._id)),
  ])
  assert.deepEqual(personal.factual, { completedDonations: 2, medicineUnits: 5 })
  assert.deepEqual(personal.received, { completedDonations: 0, medicineUnits: 0 })
  assert.deepEqual(received.received, { completedDonations: 2, medicineUnits: 103 })
  assert.deepEqual(organizationImpact.factual, { completedDonations: 1, medicineUnits: 3 })
  assert.deepEqual(platform.factual, { completedDonations: 3, medicineUnits: 105 })
  assert.equal(personal.monthlyTrends.reduce((sum, item) => sum + item.medicineUnits, 0), 5)
  assert.equal(personal.yearlyTrends.reduce((sum, item) => sum + item.medicineUnits, 0), 5)
  assert.equal(personal.estimates.estimatedWasteDivertedKg,
    personal.factual.medicineUnits * personal.estimates.methodology.environmentalFactorKgPerUnit)
  assert.equal(personal.estimates.estimatedEconomicValueInr,
    personal.factual.medicineUnits * personal.estimates.methodology.economicFactorInrPerUnit)
  assert.equal(JSON.stringify(platform).includes(donor.email), false)
  assert.equal(JSON.stringify(platform).includes(organization.name), false)
  await assert.rejects(impactService.getOrganizationImpact(String(unrelated._id)), (error) => error.status === 403)
})

test('supply and demand metrics use eligible available listings and pending requests', async () => {
  organization = await Organization.create({
    ownerId: donor._id,
    name: 'Synthetic Supply Organization',
    type: 'Charity',
    registrationNumber: 'SUPPLY-ORG-1',
    contactEmail: 'synthetic-supply@example.test',
    address: { city: 'Test City', country: 'India' },
    status: 'Active',
    verificationStatus: 'Verified',
    history: [{ action: 'Registered', actorId: donor._id, createdAt: new Date() }],
  })
  const personalStock = await createEligibleListing({ quantity: 5 })
  const organizationStock = await createEligibleListing({ quantity: 4, organizationId: organization._id })
  await createPendingRequest(personalStock.listing, personalStock.medicine, 2)
  await createPendingRequest(organizationStock.listing, organizationStock.medicine, 1)

  const [personal, orgImpact, platform] = await Promise.all([
    impactService.getPersonalImpact(String(donor._id)),
    impactService.getOrganizationImpact(String(donor._id)),
    impactService.getPlatformImpact(String(donor._id)),
  ])
  assert.equal(personal.supplyDemand.availableListedUnits, 9)
  assert.equal(personal.supplyDemand.activeListings, 2)
  assert.equal(personal.supplyDemand.pendingRequests, 0)
  assert.equal(orgImpact.supplyDemand.availableListedUnits, 4)
  assert.equal(orgImpact.supplyDemand.pendingRequests, 1)
  assert.equal(orgImpact.supplyDemand.requestedUnits, 1)
  assert.equal(platform.supplyDemand.availableListedUnits, 9)
  assert.equal(platform.supplyDemand.pendingRequests, 2)
  assert.equal(platform.supplyDemand.requestedUnits, 3)
})

test('impact API requires authentication, keeps empty metrics zero-filled, and restricts organization scope', async (t) => {
  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/impact`
  assert.equal((await fetch(`${url}/me`)).status, 401)

  const personal = await fetch(`${url}/me`, {
    headers: { Authorization: `Bearer ${generateAccessToken(String(donor._id), donor.role)}` },
  })
  assert.equal(personal.status, 200)
  const empty = await personal.json()
  assert.deepEqual(empty.factual, { completedDonations: 0, medicineUnits: 0 })
  assert.equal(empty.monthlyTrends.length, 12)
  assert.ok(empty.monthlyTrends.every((period) => period.medicineUnits === 0))
  assert.equal((await fetch(`${url}/organization`, {
    headers: { Authorization: `Bearer ${generateAccessToken(String(donor._id), donor.role)}` },
  })).status, 403)
  assert.equal((await fetch(`${url}/platform?userId=${donor._id}`, {
    headers: { Authorization: `Bearer ${generateAccessToken(String(donor._id), donor.role)}` },
  })).status, 400)
})
