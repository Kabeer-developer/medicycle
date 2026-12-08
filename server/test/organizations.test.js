const assert = require('node:assert/strict')
const { after, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { createApp } = require('../app')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Notification = require('../models/Notification')
const Organization = require('../models/Organization')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const User = require('../models/User')
const { createDonation, getDonation, browseDonations } = require('../services/donationService')
const {
  registerOrganization, updateOrganizationProfile,
  addOrganizationInventory, removeOrganizationInventory, getOrganizationDashboard,
  uploadVerificationDocument, removeVerificationDocument, documentForOwner, documentForAdmin,
  listOrganizationsForAdmin, reviewOrganization, setOrganizationSuspension,
} = require('../services/organizationService')
const { reviewMedicine } = require('../services/safetyService')
const { getNotifications } = require('../services/notificationService')
const recallRegistry = require('../services/recallRegistry')
const { DAY_MS, startOfDay } = require('../utils/expiry')
const { generateAccessToken } = require('../utils/jwtUtils')

let database
let donor
let recipient
let admin

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-organization-tests' })
  await Promise.all([
    Medicine.init(), MedicineRequest.init(), Notification.init(), Organization.init(),
    Recall.init(), RecallNotification.init(), User.init(),
  ])
}, { timeout: 240000 })

after(async () => {
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async (t) => {
  await Promise.all([
    Medicine.deleteMany({}), MedicineRequest.deleteMany({}), Notification.deleteMany({}),
    Organization.deleteMany({}), Recall.deleteMany({}), RecallNotification.deleteMany({}),
    User.deleteMany({}),
  ])
  donor = await User.create({
    email: 'organization-donor@example.test', password: 'synthetic-only', firstName: 'Test', lastName: 'Donor',
  })
  recipient = await User.create({
    email: 'organization-recipient@example.test', password: 'synthetic-only',
  })
  admin = await User.create({
    email: 'organization-admin@example.test', password: 'synthetic-only', role: 'ADMIN',
  })
  t.mock.method(recallRegistry, 'loadRecallRegistry', async () => [])
  const collections = await mongoose.connection.db.listCollections({ name: /^organizationVerification\./ }).toArray()
  for (const collection of collections) await mongoose.connection.db.dropCollection(collection.name)
})

function registrationData(overrides = {}) {
  return {
    name: 'Community Health Center',
    type: 'CommunityOrganization',
    registrationNumber: 'REG-1001',
    description: 'Community medicine donation organization.',
    contactEmail: 'contact@community.test',
    contactPhone: '+1 555 0100',
    address: { street: '1 Test Street', city: 'Test City', region: 'Test Region', postalCode: '10000', country: 'Testland' },
    ...overrides,
  }
}

async function createOrganization() {
  const result = await registerOrganization(String(donor._id), registrationData())
  return Organization.findById(result.organization._id)
}

async function createVerifiedMedicine() {
  const medicine = await Medicine.create({
    userId: donor._id, name: 'Organization medicine', genericName: 'Test generic',
    strength: '10 mg', form: 'Tablet', manufacturer: 'Test manufacturer',
    batchNumber: 'ORG-123', quantity: 10,
    expiryDate: new Date(startOfDay(new Date()).getTime() + 90 * DAY_MS),
    packagingCondition: 'Sealed', availableForDonation: true,
  })
  const current = await Medicine.findById(medicine._id)
  await reviewMedicine(String(medicine._id), String(admin._id), {
    recall: 'Clear', restriction: 'Clear', version: current.__v,
    evidence: 'Synthetic organization test safety source and current review.',
  })
  return Medicine.findById(medicine._id)
}

function pdfFile(originalname = 'registration.pdf') {
  return {
    originalname, mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nSynthetic organization verification test file.\n%%EOF'),
  }
}

async function approveOrganization(organization) {
  return reviewOrganization(String(admin._id), String(organization._id), {
    decision: 'Verified', reason: 'Registration document and organization details reviewed.',
  })
}

test('organization registration, private documents, admin verification, badge and donation gating', async () => {
  const organization = await createOrganization()
  assert.equal(organization.verificationStatus, 'Pending')
  const medicine = await createVerifiedMedicine()
  await addOrganizationInventory(String(donor._id), { medicineId: String(medicine._id) })

  await assert.rejects(
    createDonation(String(donor._id), {
      medicineId: String(medicine._id), quantity: 3, description: '',
      unusedConfirmed: true, organizationId: String(organization._id),
    }),
    (error) => error.status === 403
  )
  const uploaded = await uploadVerificationDocument(String(donor._id), pdfFile())
  const document = uploaded.organization.verificationDocuments[0]
  assert.equal(uploaded.organization.verificationStatus, 'Pending')
  const ownerDocument = await documentForOwner(String(donor._id), document._id)
  const chunks = []
  for await (const chunk of ownerDocument.bucket.openDownloadStream(new mongoose.Types.ObjectId(document._id))) {
    chunks.push(chunk)
  }
  assert.deepEqual(Buffer.concat(chunks), pdfFile().buffer)
  await assert.rejects(
    documentForOwner(String(recipient._id), document._id),
    (error) => error.status === 404
  )
  await assert.rejects(
    documentForAdmin(String(donor._id), String(organization._id), document._id),
    (error) => error.status === 403
  )

  const reviewed = await approveOrganization(organization)
  assert.equal(reviewed.organization.verifiedBadge, true)
  const listing = await createDonation(String(donor._id), {
    medicineId: String(medicine._id), quantity: 3, description: 'Unused sealed units.',
    unusedConfirmed: true, organizationId: String(organization._id),
  })
  assert.deepEqual(listing.organization, {
    _id: String(organization._id), name: organization.name,
    type: organization.type, verified: true,
  })
  const publicListings = await browseDonations(String(recipient._id))
  assert.equal(publicListings[0].organization.verified, true)
  const dashboard = await getOrganizationDashboard(String(donor._id))
  assert.equal(dashboard.inventory.length, 1)
  assert.equal(dashboard.donations.length, 1)

  const pendingNotification = await getNotifications(String(donor._id))
  assert.ok(pendingNotification.notifications.some((item) => item.category === 'organization'))
})

test('verification validation, rejection, suspension, reactivation and re-verification rules', async () => {
  const organization = await createOrganization()
  await assert.rejects(
    approveOrganization(organization),
    (error) => error.status === 409
  )
  await uploadVerificationDocument(String(donor._id), pdfFile())
  const rejected = await reviewOrganization(String(admin._id), String(organization._id), {
    decision: 'Rejected', reason: 'Registration proof is unclear; submit a readable copy.',
  })
  assert.equal(rejected.organization.verificationStatus, 'Rejected')
  assert.equal(rejected.organization.verifiedBadge, false)

  await uploadVerificationDocument(String(donor._id), pdfFile('resubmitted.pdf'))
  const verified = await approveOrganization(organization)
  assert.equal(verified.organization.verificationStatus, 'Verified')
  const suspended = await setOrganizationSuspension(String(admin._id), String(organization._id), {
    status: 'Suspended', reason: 'Suspended pending an administrative compliance review.',
  })
  assert.equal(suspended.organization.verifiedBadge, false)
  await assert.rejects(
    addOrganizationInventory(String(donor._id), { medicineId: String((await createVerifiedMedicine())._id) }),
    (error) => error.status === 404
  )
  const reactivated = await setOrganizationSuspension(String(admin._id), String(organization._id), {
    status: 'Active', reason: 'Compliance review completed and access restored.',
  })
  assert.equal(reactivated.organization.verifiedBadge, true)

  const updated = await updateOrganizationProfile(String(donor._id), { name: 'Renamed Community Center' })
  assert.equal(updated.organization.verificationStatus, 'Pending')
  assert.equal(updated.organization.verifiedBadge, false)
})

test('organization inventory ownership, document validation and admin review authority are enforced', async () => {
  const organization = await createOrganization()
  const medicine = await createVerifiedMedicine()
  await assert.rejects(
    addOrganizationInventory(String(recipient._id), { medicineId: String(medicine._id) }),
    (error) => error.status === 404
  )
  await assert.rejects(
    uploadVerificationDocument(String(recipient._id), pdfFile()),
    (error) => error.status === 404
  )
  await assert.rejects(
    uploadVerificationDocument(String(donor._id), {
      originalname: 'spoofed.pdf', mimetype: 'application/pdf', buffer: Buffer.from('not a PDF file'),
    }),
    (error) => error.status === 400
  )
  await assert.rejects(
    reviewOrganization(String(recipient._id), String(organization._id), {
      decision: 'Verified', reason: 'Unauthorized user attempting review.',
    }),
    (error) => error.status === 403
  )
  const adminList = await listOrganizationsForAdmin(String(admin._id), { verificationStatus: 'Pending', page: '1' })
  assert.equal(adminList.total, 1)
  assert.equal(adminList.organizations[0].ownerId, String(donor._id))

  await addOrganizationInventory(String(donor._id), { medicineId: String(medicine._id) })
  const dashboard = await getOrganizationDashboard(String(donor._id))
  assert.equal(dashboard.inventory[0]._id, String(medicine._id))
  await removeOrganizationInventory(String(donor._id), String(medicine._id))
  assert.equal((await getOrganizationDashboard(String(donor._id))).inventory.length, 0)
})

test('suspended organization donations become unavailable and cannot receive new requests', async () => {
  const organization = await createOrganization()
  const medicine = await createVerifiedMedicine()
  await addOrganizationInventory(String(donor._id), { medicineId: String(medicine._id) })
  await uploadVerificationDocument(String(donor._id), pdfFile())
  await approveOrganization(organization)
  const listing = await createDonation(String(donor._id), {
    medicineId: String(medicine._id), quantity: 3, description: '',
    unusedConfirmed: true, organizationId: String(organization._id),
  })
  await setOrganizationSuspension(String(admin._id), String(organization._id), {
    status: 'Suspended', reason: 'Suspended for an administrative policy review.',
  })

  assert.equal((await browseDonations(String(recipient._id))).length, 0)
  await assert.rejects(
    getDonation(listing._id, String(recipient._id)),
    (error) => error.status === 404
  )
  const ownerView = await getDonation(listing._id, String(donor._id))
  assert.equal(ownerView.status, 'Unavailable')
})

test('organization HTTP endpoints authenticate uploads and keep document access owner-scoped', async () => {
  const server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/organizations`
  const token = generateAccessToken(String(donor._id), donor.role)
  try {
    const registration = await fetch(baseUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(registrationData()),
    })
    assert.equal(registration.status, 201)
    const profile = await registration.json()

    const body = new FormData()
    const file = pdfFile()
    body.append('document', new Blob([file.buffer], { type: file.mimetype }), file.originalname)
    const upload = await fetch(`${baseUrl}/me/documents`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, body,
    })
    assert.equal(upload.status, 201)
    const uploaded = await upload.json()
    const document = uploaded.organization.verificationDocuments[0]
    assert.equal(uploaded.organization._id, profile.organization._id)

    const download = await fetch(`${baseUrl}/me/documents/${document._id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(download.status, 200)
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), file.buffer)

    const removed = await removeVerificationDocument(String(donor._id), document._id)
    assert.equal(removed.organization.verificationStatus, 'Pending')
    await assert.rejects(documentForOwner(String(donor._id), document._id), (error) => error.status === 404)

    const forbiddenAdminView = await fetch(`${baseUrl}/admin`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(forbiddenAdminView.status, 403)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
})
