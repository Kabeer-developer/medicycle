const path = require('node:path')
const { Readable } = require('node:stream')
const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const User = require('../models/User')
const { requireSafetyAdmin } = require('./safetyService')

const organizationTypes = ['NGO', 'Pharmacy', 'Charity', 'CommunityOrganization']
const maxDocumentSize = 5 * 1024 * 1024
const maxDocuments = 5

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value, label = 'organization') {
  if (!mongoose.isObjectIdOrHexString(value)) fail(`Invalid ${label} ID.`)
}

function requiredText(value, label, min, max) {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    fail(`${label} must contain ${min}-${max} characters.`)
  }
  return value.trim()
}

function validateAddress(value) {
  const allowed = ['street', 'city', 'region', 'postalCode', 'country']
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some((key) => !allowed.includes(key))) fail('Provide a valid organization address.')
  return {
    street: value.street === undefined ? '' : requiredText(value.street, 'Street', 0, 200),
    city: requiredText(value.city, 'City', 1, 100),
    region: value.region === undefined ? '' : requiredText(value.region, 'Region', 0, 100),
    postalCode: value.postalCode === undefined ? '' : requiredText(value.postalCode, 'Postal code', 0, 40),
    country: requiredText(value.country, 'Country', 1, 100),
  }
}

function validateRegistration(data) {
  const fields = ['name', 'type', 'registrationNumber', 'description', 'contactEmail', 'contactPhone', 'address']
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !fields.includes(key))) fail('Unsupported organization registration fields.')
  if (!organizationTypes.includes(data.type)) fail('Select a supported organization type.')
  const contactEmail = requiredText(data.contactEmail, 'Contact email', 3, 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) fail('Provide a valid organization contact email.')
  return {
    name: requiredText(data.name, 'Organization name', 2, 160),
    type: data.type,
    registrationNumber: requiredText(data.registrationNumber, 'Registration number', 2, 100),
    description: data.description === undefined ? '' : requiredText(data.description, 'Description', 0, 2000),
    contactEmail,
    contactPhone: data.contactPhone === undefined ? '' : requiredText(data.contactPhone, 'Contact phone', 0, 40),
    address: validateAddress(data.address),
  }
}

function presentOrganization(organization) {
  if (!organization) return null
  const record = organization.toObject ? organization.toObject() : organization
  return {
    _id: String(record._id),
    name: record.name,
    type: record.type,
    registrationNumber: record.registrationNumber,
    description: record.description,
    contactEmail: record.contactEmail,
    contactPhone: record.contactPhone,
    address: record.address,
    status: record.status,
    verificationStatus: record.verificationStatus,
    rejectionReason: record.rejectionReason,
    verifiedAt: record.verifiedAt,
    verifiedBy: record.verifiedBy ? String(record.verifiedBy) : null,
    verifiedBadge: record.status === 'Active' && record.verificationStatus === 'Verified',
    verificationDocuments: (record.verificationDocuments || []).map((document) => ({
      _id: String(document._id), fileName: document.fileName,
      contentType: document.contentType, size: document.size, uploadedAt: document.uploadedAt,
    })),
    inventoryMedicineIds: (record.inventoryMedicineIds || []).map(String),
    history: (record.history || []).map((event) => ({
      action: event.action, actorId: String(event.actorId),
      reason: event.reason || '', createdAt: event.createdAt,
    })),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...(record.ownerId ? { ownerId: String(record.ownerId) } : {}),
  }
}

async function activeAccount(userId) {
  validateId(String(userId), 'user')
  const user = await User.findById(userId).select('status').lean()
  if (!user || user.status !== 'active') fail('An active account is required for organization management.', 403)
}

async function ownedOrganization(userId, { activeOnly = false } = {}) {
  await activeAccount(userId)
  const organization = await Organization.findOne({
    ownerId: userId, ...(activeOnly ? { status: 'Active' } : {}),
  })
  if (!organization) fail('Organization not found.', 404)
  return organization
}

async function saveOrganization(organization, conflictMessage = 'Organization changed. Refresh and retry.') {
  try {
    return await organization.save()
  } catch (error) {
    if (error.name === 'VersionError') fail(conflictMessage, 409)
    throw error
  }
}

async function getMyOrganization(userId) {
  await activeAccount(userId)
  const organization = await Organization.findOne({ ownerId: userId }).lean()
  return { organization: presentOrganization(organization) }
}

async function registerOrganization(userId, data) {
  await activeAccount(userId)
  const profile = validateRegistration(data)
  if (await Organization.exists({ ownerId: userId })) fail('Your account already has an organization profile.', 409)
  const createdAt = new Date()
  try {
    const organization = await Organization.create({
      ownerId: userId, ...profile, verificationStatus: 'Pending', status: 'Active',
      history: [{ action: 'Registered', actorId: userId, createdAt }],
    })
    return { organization: presentOrganization(organization) }
  } catch (error) {
    if (error.code === 11000) fail('Your account already has an organization profile.', 409)
    throw error
  }
}

async function updateOrganizationProfile(userId, data) {
  const organization = await ownedOrganization(userId)
  const fields = ['name', 'type', 'registrationNumber', 'description', 'contactEmail', 'contactPhone', 'address']
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length ||
      Object.keys(data).some((key) => !fields.includes(key))) fail('Unsupported organization settings.')
  const changes = {}
  if (Object.hasOwn(data, 'name')) changes.name = requiredText(data.name, 'Organization name', 2, 160)
  if (Object.hasOwn(data, 'type')) {
    if (!organizationTypes.includes(data.type)) fail('Select a supported organization type.')
    changes.type = data.type
  }
  if (Object.hasOwn(data, 'registrationNumber')) {
    changes.registrationNumber = requiredText(data.registrationNumber, 'Registration number', 2, 100)
  }
  if (Object.hasOwn(data, 'description')) changes.description = requiredText(data.description, 'Description', 0, 2000)
  if (Object.hasOwn(data, 'contactEmail')) {
    changes.contactEmail = requiredText(data.contactEmail, 'Contact email', 3, 254).toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(changes.contactEmail)) fail('Provide a valid organization contact email.')
  }
  if (Object.hasOwn(data, 'contactPhone')) changes.contactPhone = requiredText(data.contactPhone, 'Contact phone', 0, 40)
  if (Object.hasOwn(data, 'address')) changes.address = validateAddress(data.address)

  const identityChanged = ['name', 'type', 'registrationNumber'].some((field) =>
    Object.hasOwn(changes, field) && changes[field] !== organization[field]
  )
  Object.assign(organization, changes)
  if (identityChanged && organization.verificationStatus === 'Verified') {
    organization.verificationStatus = 'Pending'
    organization.verifiedAt = null
    organization.verifiedBy = null
    organization.rejectionReason = ''
  }
  organization.history.push({
    action: 'ProfileUpdated', actorId: userId,
    reason: identityChanged ? 'Organization identity details changed; re-verification is required.' : '',
    createdAt: new Date(),
  })
  await saveOrganization(organization)
  return { organization: presentOrganization(organization) }
}

async function addOrganizationInventory(userId, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).length !== 1 || !Object.hasOwn(data, 'medicineId')) {
    fail('Provide a medicine ID to add to organization inventory.')
  }
  validateId(data.medicineId, 'medicine')
  const organization = await ownedOrganization(userId, { activeOnly: true })
  const medicine = await Medicine.findOne({ _id: data.medicineId, userId }).select('_id').lean()
  if (!medicine) fail('Only medicine in your own inventory can be added to the organization.', 404)
  if (organization.inventoryMedicineIds.some((id) => String(id) === String(medicine._id))) {
    return { organization: presentOrganization(organization) }
  }
  organization.inventoryMedicineIds.push(medicine._id)
  await saveOrganization(organization)
  return { organization: presentOrganization(organization) }
}

async function removeOrganizationInventory(userId, medicineId) {
  validateId(medicineId, 'medicine')
  const organization = await ownedOrganization(userId)
  const medicine = await Medicine.findOne({
    _id: medicineId, userId,
    donationListings: { $elemMatch: {
      organizationId: organization._id,
      $or: [{ status: 'Active' }, { 'reservations.status': 'Active' }],
    } },
  }).select('_id').lean()
  if (medicine) fail('Cancel organization listings and release active reservations before removing this medicine.', 409)
  organization.inventoryMedicineIds = organization.inventoryMedicineIds.filter((id) => String(id) !== String(medicineId))
  await saveOrganization(organization)
  return { organization: presentOrganization(organization) }
}

async function assertVerifiedOrganizationForListing(organizationId, userId, medicineId) {
  validateId(String(organizationId))
  const organization = await Organization.findOne({
    _id: organizationId, ownerId: userId, status: 'Active', verificationStatus: 'Verified',
    inventoryMedicineIds: medicineId,
  }).lean()
  if (!organization) fail('Only verified, active organizations may publish donations from their linked inventory.', 403)
  return organization
}

async function getOrganizationDashboard(userId) {
  const organization = await ownedOrganization(userId)
  const [inventory, donationRecords] = await Promise.all([
    Medicine.find({ _id: { $in: organization.inventoryMedicineIds }, userId })
      .select('name genericName strength form quantity expiryDate packagingCondition').lean(),
    Medicine.find({ userId, 'donationListings.organizationId': organization._id })
      .select('name donationListings').lean(),
  ])
  const donations = donationRecords.flatMap((medicine) => medicine.donationListings
    .filter((listing) => String(listing.organizationId) === String(organization._id))
    .map((listing) => ({
      _id: String(listing._id), medicineName: medicine.name,
      quantity: listing.quantity, status: listing.status,
      createdAt: listing.createdAt, updatedAt: listing.updatedAt,
    })))
  const listingIds = donations.map((listing) => listing._id)
  const requests = listingIds.length ? await MedicineRequest.find({
    donorId: userId, listingId: { $in: listingIds },
  }).select('listingId medicine.name status quantity createdAt updatedAt').sort({ updatedAt: -1 }).lean() : []
  return {
    organization: presentOrganization(organization),
    inventory: inventory.map((medicine) => ({
      _id: String(medicine._id), name: medicine.name,
      genericName: medicine.genericName || '', strength: medicine.strength || '',
      form: medicine.form || '', quantity: medicine.quantity,
      expiryDate: medicine.expiryDate, packagingCondition: medicine.packagingCondition,
    })),
    donations,
    requests: requests.map((request) => ({
      _id: String(request._id), listingId: String(request.listingId),
      medicineName: request.medicine.name, status: request.status,
      quantity: request.quantity, createdAt: request.createdAt, updatedAt: request.updatedAt,
    })),
  }
}

async function listOrganizationsForAdmin(userId, filters = {}) {
  await requireSafetyAdmin(userId)
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      Object.keys(filters).some((key) => !['verificationStatus', 'status', 'page'].includes(key))) {
    fail('Unsupported organization filters.')
  }
  const pageValue = filters.page || '1'
  if (typeof pageValue !== 'string' || !/^[1-9]\d{0,5}$/.test(pageValue)) fail('Invalid organization page.')
  if (filters.verificationStatus && !['Pending', 'Verified', 'Rejected'].includes(filters.verificationStatus)) {
    fail('Invalid verification status filter.')
  }
  if (filters.status && !['Active', 'Suspended'].includes(filters.status)) fail('Invalid organization status filter.')
  const page = Number(pageValue)
  const query = {
    ...(filters.verificationStatus ? { verificationStatus: filters.verificationStatus } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  }
  const [organizations, total] = await Promise.all([
    Organization.find(query).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * 20).limit(20).lean(),
    Organization.countDocuments(query),
  ])
  return { page, pageSize: 20, total, organizations: organizations.map(presentOrganization) }
}

async function reviewOrganization(userId, organizationId, data) {
  await requireSafetyAdmin(userId)
  validateId(organizationId)
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['decision', 'reason'].includes(key))) {
    fail('Unsupported organization review fields.')
  }
  if (!['Verified', 'Rejected'].includes(data.decision)) fail('Decision must be Verified or Rejected.')
  const reason = requiredText(data.reason, 'Review reason', 10, 1000)
  const organization = await Organization.findById(organizationId)
  if (!organization) fail('Organization not found.', 404)
  if (organization.status !== 'Active') fail('Suspended organizations cannot be verified.', 409)
  if (organization.verificationStatus !== 'Pending') fail('Only pending organizations can be reviewed.', 409)
  if (!organization.verificationDocuments.length) fail('At least one verification document is required.', 409)
  organization.verificationStatus = data.decision
  organization.rejectionReason = data.decision === 'Rejected' ? reason : ''
  organization.verifiedAt = data.decision === 'Verified' ? new Date() : null
  organization.verifiedBy = data.decision === 'Verified' ? userId : null
  organization.history.push({ action: data.decision, actorId: userId, reason, createdAt: new Date() })
  await saveOrganization(organization, 'Organization changed during review. Refresh and retry.')
  return { organization: presentOrganization(organization) }
}

async function setOrganizationSuspension(userId, organizationId, data) {
  await requireSafetyAdmin(userId)
  validateId(organizationId)
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['status', 'reason'].includes(key))) {
    fail('Unsupported organization suspension fields.')
  }
  if (!['Active', 'Suspended'].includes(data.status)) fail('Status must be Active or Suspended.')
  const reason = requiredText(data.reason, 'Suspension reason', 10, 1000)
  const organization = await Organization.findById(organizationId)
  if (!organization) fail('Organization not found.', 404)
  if (organization.status === data.status) fail(`Organization is already ${data.status.toLowerCase()}.`, 409)
  organization.status = data.status
  organization.history.push({
    action: data.status === 'Suspended' ? 'Suspended' : 'Reactivated',
    actorId: userId, reason, createdAt: new Date(),
  })
  await saveOrganization(organization, 'Organization status changed. Refresh and retry.')
  return { organization: presentOrganization(organization) }
}

function gridFsBucket() {
  if (!mongoose.connection.db) fail('Document storage is unavailable.', 503)
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'organizationVerification' })
}

function detectDocumentType(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length < 8 || file.buffer.length > maxDocumentSize) {
    fail('Verification document must be between 8 bytes and 5 MB.')
  }
  if (file.mimetype === 'application/pdf' && file.buffer.subarray(0, 5).toString() === '%PDF-') return 'application/pdf'
  if (file.mimetype === 'image/png' && file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return 'image/png'
  }
  if (file.mimetype === 'image/jpeg' && file.buffer[0] === 255 && file.buffer[1] === 216 && file.buffer[2] === 255) {
    return 'image/jpeg'
  }
  fail('Document must be a valid PDF, JPEG, or PNG file.')
}

async function uploadVerificationDocument(userId, file) {
  const organization = await ownedOrganization(userId, { activeOnly: true })
  if (organization.verificationDocuments.length >= maxDocuments) fail(`At most ${maxDocuments} verification documents may be submitted.`, 409)
  const contentType = detectDocumentType(file)
  const fileName = path.basename(file.originalname || 'verification-document')
    .replace(/[^\w.-]/g, '_').slice(0, 180) || 'verification-document'
  const bucket = gridFsBucket()
  const documentId = new mongoose.Types.ObjectId()
  const upload = bucket.openUploadStream(fileName, {
    id: documentId,
    metadata: { organizationId: organization._id, ownerId: organization.ownerId, contentType },
  })
  let uploaded = false
  try {
    await new Promise((resolve, reject) => {
      upload.once('error', reject)
      upload.once('finish', resolve)
      Readable.from([file.buffer]).pipe(upload)
    })
    uploaded = true
    const uploadedAt = new Date()
    organization.verificationDocuments.push({
      _id: documentId, fileName, contentType, size: file.buffer.length, uploadedAt,
    })
    organization.verificationStatus = 'Pending'
    organization.rejectionReason = ''
    organization.verifiedAt = null
    organization.verifiedBy = null
    organization.history.push({
      action: 'DocumentSubmitted', actorId: userId, reason: 'Verification document submitted.',
      createdAt: uploadedAt,
    })
    await saveOrganization(organization, 'Organization changed while uploading the document. Refresh and retry.')
    return { organization: presentOrganization(organization) }
  } catch (error) {
    if (uploaded) await bucket.delete(documentId)
    throw error
  }
}

async function removeVerificationDocument(userId, documentId) {
  validateId(documentId, 'document')
  const organization = await ownedOrganization(userId)
  const index = organization.verificationDocuments.findIndex((item) => String(item._id) === String(documentId))
  if (index < 0) fail('Verification document not found.', 404)
  organization.verificationDocuments.splice(index, 1)
  organization.verificationStatus = 'Pending'
  organization.rejectionReason = ''
  organization.verifiedAt = null
  organization.verifiedBy = null
  organization.history.push({
    action: 'DocumentRemoved', actorId: userId,
    reason: 'Verification document removed by organization owner.',
    createdAt: new Date(),
  })
  await saveOrganization(organization, 'Organization changed while removing the document. Refresh and retry.')
  await gridFsBucket().delete(new mongoose.Types.ObjectId(documentId))
  return { organization: presentOrganization(organization) }
}

async function documentForOwner(userId, documentId) {
  validateId(documentId, 'document')
  const organization = await ownedOrganization(userId)
  const document = organization.verificationDocuments.find((item) => String(item._id) === String(documentId))
  if (!document) fail('Verification document not found.', 404)
  return { document, bucket: gridFsBucket() }
}

async function documentForAdmin(userId, organizationId, documentId) {
  await requireSafetyAdmin(userId)
  validateId(organizationId)
  validateId(documentId, 'document')
  const organization = await Organization.findById(organizationId)
  if (!organization) fail('Organization not found.', 404)
  const document = organization.verificationDocuments.find((item) => String(item._id) === String(documentId))
  if (!document) fail('Verification document not found.', 404)
  return { document, bucket: gridFsBucket() }
}

module.exports = {
  organizationTypes, presentOrganization, getMyOrganization, registerOrganization,
  updateOrganizationProfile, addOrganizationInventory, removeOrganizationInventory,
  assertVerifiedOrganizationForListing, getOrganizationDashboard, listOrganizationsForAdmin,
  reviewOrganization, setOrganizationSuspension, uploadVerificationDocument,
  removeVerificationDocument, documentForOwner, documentForAdmin,
}
