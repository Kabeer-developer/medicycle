const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const User = require('../models/User')
const Organization = require('../models/Organization')
const { donationStartDate, getListingState } = require('../utils/donations')
const { assertSafety } = require('../utils/safety')
const { DAY_MS } = require('../utils/expiry')
const recallRegistry = require('./recallRegistry')
const UserLocation = require('../models/UserLocation')
const { approximateCoordinates, distanceKm, invalidLocation } = require('../utils/location')
const { availableQuantity, reservedQuantity } = require('../utils/reservations')
const { assertVerifiedOrganizationForListing } = require('./organizationService')

const publicMedicineFields = 'userId name genericName strength form manufacturer batchNumber expiryDate packagingCondition imageUrl quantity availableForDonation donationListings safetyReview __v'
const publicUserFields = 'firstName lastName status'
const statuses = ['Active', 'Cancelled', 'Completed', 'Expired', 'Unavailable', 'ReviewRequired']
const forms = Medicine.schema.path('form').enumValues

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value) {
  if (!mongoose.isObjectIdOrHexString(value)) fail('Invalid medicine or listing ID.')
}

function validateDetails(data, existing) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail('Listing details are required.')
  const allowed = existing ? ['quantity', 'description', 'unusedConfirmed']
    : ['medicineId', 'quantity', 'description', 'unusedConfirmed', 'organizationId']
  if (Object.keys(data).some((key) => !allowed.includes(key))) fail('Unsupported listing field.')
  const quantity = Object.hasOwn(data, 'quantity') ? data.quantity : existing?.quantity
  const description = Object.hasOwn(data, 'description') ? data.description : existing?.description || ''
  if (!Number.isSafeInteger(quantity) || quantity <= 0) fail('Quantity must be a positive whole number.')
  if (typeof description !== 'string' || description.trim().length > 2000) {
    fail('Description must be text of at most 2000 characters.')
  }
  const unusedConfirmed = Object.hasOwn(data, 'unusedConfirmed') ? data.unusedConfirmed : existing?.unusedConfirmed
  if (unusedConfirmed !== true) fail('Confirm that the listed units are unused and sealed.')
  if (Object.hasOwn(data, 'organizationId') && !mongoose.isObjectIdOrHexString(data.organizationId)) {
    fail('Invalid organization ID.')
  }
  return {
    quantity, description: description.trim(), unusedConfirmed,
    ...(data.organizationId ? { organizationId: data.organizationId } : {}),
  }
}

async function activeDonor(userId) {
  const donor = await User.findById(userId).select(publicUserFields).lean()
  if (!donor || donor.status !== 'active') fail('An active donor account is required.', 403)
  return donor
}

function presentListing(medicine, listing, donor, viewerId, now = new Date(), recalls, organization = null) {
  const canManage = String(medicine.userId) === String(viewerId)
  const reserved = reservedQuantity(listing, now)
  const listingState = getListingState(medicine, listing, donor?.status === 'active', now, recalls)
  if (listing.organizationId && !organization && listingState.status === 'Active') {
    listingState.status = 'Unavailable'
    listingState.reasons = [...listingState.reasons, 'Organization verification is not active.']
  }
  return {
    _id: String(listing._id),
    quantity: listing.quantity,
    reservedQuantity: reserved,
    availableQuantity: availableQuantity(listing, now),
    description: listing.description,
    unusedConfirmed: listing.unusedConfirmed,
    ...listingState,
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
    cancelledAt: listing.cancelledAt,
    canManage,
    ...(canManage ? { inventoryQuantity: medicine.quantity } : {}),
    donor: {
      displayName: donor ? [donor.firstName, donor.lastName].filter(Boolean).join(' ') || 'MediCycle donor' : 'Unavailable donor',
    },
    ...(organization ? {
      organization: {
        _id: String(organization._id), name: organization.name,
        type: organization.type, verified: true,
      },
    } : {}),
    medicine: {
      _id: String(medicine._id), name: medicine.name, genericName: medicine.genericName,
      strength: medicine.strength, form: medicine.form, manufacturer: medicine.manufacturer,
      batchNumber: medicine.batchNumber, expiryDate: medicine.expiryDate,
      packagingCondition: medicine.packagingCondition, imageUrl: medicine.imageUrl,
    },
  }
}

async function organizationForListing(medicine, listing) {
  if (!listing.organizationId) return null
  return Organization.findOne({
    _id: listing.organizationId, ownerId: medicine.userId,
    status: 'Active', verificationStatus: 'Verified',
  }).select('name type ownerId status verificationStatus').lean()
}

async function ownedListing(listingId, userId) {
  validateId(listingId)
  const medicine = await Medicine.findOne({ userId, 'donationListings._id': listingId })
    .select(publicMedicineFields).lean()
  if (!medicine) fail('Donation listing not found.', 404)
  return {
    medicine,
    listing: medicine.donationListings.find((item) => String(item._id) === String(listingId)),
  }
}

async function createDonation(userId, data) {
  const details = validateDetails(data)
  validateId(data.medicineId)
  const donor = await activeDonor(userId)
  const medicine = await Medicine.findOne({ _id: data.medicineId, userId }).lean()
  if (!medicine) fail('Medicine not found in your inventory.', 404)
  if (details.organizationId) {
    await assertVerifiedOrganizationForListing(details.organizationId, userId, medicine._id)
  }
  if ((medicine.donationListings || []).some((listing) => listing.status === 'Active')) {
    fail('This medicine already has an active listing. Edit or cancel it first.', 409)
  }
  const now = new Date()
  const recalls = await recallRegistry.loadRecallRegistry()
  assertSafety(medicine, { ...details, stage: 'publish', now, recalls })
  const listingId = new mongoose.Types.ObjectId()
  // Listing and stock live in one document so concurrent edits cannot over-list it.
  const updated = await Medicine.findOneAndUpdate({
    _id: medicine._id, userId, __v: medicine.__v,
    availableForDonation: true, packagingCondition: 'Sealed',
    expiryDate: { $gte: donationStartDate(now) },
    quantity: { $gte: details.quantity },
    donationListings: { $not: { $elemMatch: { status: 'Active' } } },
  }, {
    $push: { donationListings: { _id: listingId, ...details, status: 'Active' } },
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true }).lean()
  if (!updated) fail('Inventory changed while publishing. Refresh and try again.', 409)
  const listing = updated.donationListings.find((item) => item._id.equals(listingId))
  const organization = await organizationForListing(updated, listing)
  return presentListing(updated, updated.donationListings.find((item) => item._id.equals(listingId)), donor, userId,
    new Date(), await recallRegistry.loadRecallRegistry(), organization)
}

async function editDonation(listingId, userId, data) {
  const { medicine, listing } = await ownedListing(listingId, userId)
  if (listing.status !== 'Active') fail('A cancelled listing cannot be edited.', 409)
  if (listing.organizationId) await assertVerifiedOrganizationForListing(listing.organizationId, userId, medicine._id)
  const details = validateDetails(data, listing)
  if (details.quantity < reservedQuantity(listing)) {
    fail('Listing quantity cannot be reduced below its active reserved quantity.', 409)
  }
  const donor = await activeDonor(userId)
  const now = new Date()
  const recalls = await recallRegistry.loadRecallRegistry()
  assertSafety(medicine, { ...details, stage: 'edit', now, recalls })
  const updated = await Medicine.findOneAndUpdate({
    _id: medicine._id, userId, __v: medicine.__v,
    availableForDonation: true, packagingCondition: 'Sealed',
    expiryDate: { $gte: donationStartDate(now) }, quantity: { $gte: details.quantity },
    donationListings: { $elemMatch: { _id: listing._id, status: 'Active' } },
  }, {
    $set: {
      'donationListings.$.quantity': details.quantity,
      'donationListings.$.description': details.description,
      'donationListings.$.unusedConfirmed': details.unusedConfirmed,
    },
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true }).lean()
  if (!updated) fail('Inventory or listing changed. Refresh and try again.', 409)
  const updatedListing = updated.donationListings.find((item) => item._id.equals(listing._id))
  const organization = await organizationForListing(updated, updatedListing)
  return presentListing(updated, updated.donationListings.find((item) => item._id.equals(listing._id)), donor, userId,
    new Date(), await recallRegistry.loadRecallRegistry(), organization)
}

async function cancelDonation(listingId, userId) {
  const { medicine, listing } = await ownedListing(listingId, userId)
  const donor = await User.findById(userId).select(publicUserFields).lean()
  if (listing.status === 'Cancelled') return presentListing(medicine, listing, donor, userId,
    new Date(), await recallRegistry.loadRecallRegistry(), await organizationForListing(medicine, listing))
  if (reservedQuantity(listing) > 0) fail('Release or wait for active reservations before cancelling this listing.', 409)
  const updated = await Medicine.findOneAndUpdate({
    _id: medicine._id, userId, __v: medicine.__v,
    donationListings: { $elemMatch: { _id: listing._id, status: 'Active' } },
  }, {
    $set: { 'donationListings.$.status': 'Cancelled', 'donationListings.$.cancelledAt': new Date() },
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true }).lean()
  if (!updated) fail('Listing changed while cancelling. Refresh and try again.', 409)
  const cancelledListing = updated.donationListings.find((item) => item._id.equals(listing._id))
  return presentListing(updated, cancelledListing, donor, userId,
    new Date(), await recallRegistry.loadRecallRegistry(), await organizationForListing(updated, cancelledListing))
}

async function getDonation(listingId, viewerId) {
  validateId(listingId)
  const medicine = await Medicine.findOne({ 'donationListings._id': listingId }).select(publicMedicineFields).lean()
  if (!medicine) fail('Donation listing not found.', 404)
  const listing = medicine.donationListings.find((item) => String(item._id) === String(listingId))
  if (listing.status === 'Cancelled' && String(medicine.userId) !== String(viewerId)) {
    fail('Donation listing not found.', 404)
  }
  const organization = await organizationForListing(medicine, listing)
  if (listing.organizationId && !organization && String(medicine.userId) !== String(viewerId)) {
    fail('Donation listing not found.', 404)
  }
  const donor = await User.findById(medicine.userId).select(publicUserFields).lean()
  return presentListing(medicine, listing, donor, viewerId, new Date(), await recallRegistry.loadRecallRegistry(), organization)
}

async function browseDonations(viewerId, filters = {}, nearby = null) {
  for (const [key, value] of Object.entries(filters)) {
    if (!['mine', 'search', 'form', 'status', 'sortBy', 'expiryWithin'].includes(key) ||
        typeof value !== 'string') fail('Invalid donation filter.')
  }
  if (filters.mine && !['true', 'false'].includes(filters.mine)) fail('Invalid listing scope.')
  const mine = filters.mine === 'true'
  if (filters.form && !forms.includes(filters.form)) fail('Invalid medicine form.')
  if (filters.status && (!statuses.includes(filters.status) || (!mine && filters.status !== 'Active'))) {
    fail('Invalid listing status filter.')
  }
  if (filters.expiryWithin && !['7', '15', '30'].includes(filters.expiryWithin)) fail('Invalid expiry window.')
  const sortBy = filters.sortBy || (nearby ? 'distance' : 'newest')
  if (!['newest', 'oldest', 'expiry', 'quantity', 'name', 'distance'].includes(sortBy)) fail('Invalid donation sort order.')
  if (sortBy === 'distance' && !nearby) fail('Choose an approximate search location to sort by distance.')
  const now = new Date()
  const query = mine ? { userId: viewerId, 'donationListings.0': { $exists: true } } : {
    donationListings: { $elemMatch: { status: 'Active' } },
    availableForDonation: true, packagingCondition: 'Sealed',
    expiryDate: { $gte: donationStartDate(now) }, quantity: { $gt: 0 },
  }
  const medicines = await Medicine.find(query).select(publicMedicineFields).lean()
  const recalls = await recallRegistry.loadRecallRegistry()
  const donors = await User.find({ _id: { $in: medicines.map((medicine) => medicine.userId) } })
    .select(publicUserFields).lean()
  const donorMap = new Map(donors.map((donor) => [String(donor._id), donor]))
  const organizationIds = [...new Set(medicines.flatMap((medicine) =>
    medicine.donationListings.map((listing) => listing.organizationId).filter(Boolean).map(String)
  ))]
  const organizations = organizationIds.length ? await Organization.find({
    _id: { $in: organizationIds }, status: 'Active', verificationStatus: 'Verified',
  }).select('name type ownerId status verificationStatus').lean() : []
  const organizationMap = new Map(organizations.map((organization) => [String(organization._id), organization]))
  const distances = new Map()
  if (nearby) {
    const locations = await UserLocation.find({
      _id: { $in: donors.filter((donor) => donor.status === 'active').map((donor) => donor._id) },
      sharingEnabled: true,
    }).select('latitude longitude').lean()
    for (const location of locations) {
      const coordinates = approximateCoordinates(location.latitude, location.longitude)
      distances.set(String(location._id), distanceKm(nearby.origin, coordinates))
    }
  }
  const search = (filters.search || '').trim().toLowerCase()
  const listingDistances = new Map()
  const results = medicines.flatMap((medicine) => {
    const distance = distances.get(String(medicine.userId))
    if (nearby && (distance === undefined || distance > nearby.radiusKm)) return []
    return medicine.donationListings.map((listing) => {
      if (nearby) listingDistances.set(String(listing._id), distance)
      const organization = listing.organizationId
        ? organizationMap.get(String(listing.organizationId))
        : null
      return {
        ...presentListing(medicine, listing, donorMap.get(String(medicine.userId)), viewerId, now, recalls,
          organization && String(organization.ownerId) === String(medicine.userId) ? organization : null),
        ...(nearby ? { distanceKm: Math.round(distance), distanceApproximate: true } : {}),
      }
    })
  }).filter((listing) => (mine || (listing.status === 'Active' && listing.availableQuantity > 0)) &&
    (!filters.status || listing.status === filters.status) &&
    (!filters.form || listing.medicine.form === filters.form) &&
    (!search || `${listing.medicine.name} ${listing.medicine.genericName || ''} ${listing.description}`.toLowerCase().includes(search)) &&
    (!filters.expiryWithin || (listing.status === 'Active' &&
      new Date(listing.medicine.expiryDate) < new Date(donationStartDate(now).getTime() + Number(filters.expiryWithin) * DAY_MS)))
  )
  const compare = {
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    expiry: (a, b) => new Date(a.medicine.expiryDate) - new Date(b.medicine.expiryDate),
    quantity: (a, b) => b.availableQuantity - a.availableQuantity,
    name: (a, b) => a.medicine.name.localeCompare(b.medicine.name),
    distance: (a, b) => listingDistances.get(a._id) - listingDistances.get(b._id),
  }[sortBy]
  return results.sort((a, b) => compare(a, b) || a._id.localeCompare(b._id))
}

async function browseNearbyDonations(viewerId, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['latitude', 'longitude', 'radiusKm', 'filters'].includes(key))) {
    invalidLocation('Unsupported nearby search fields.')
  }
  const origin = approximateCoordinates(data.latitude, data.longitude)
  if (typeof data.radiusKm !== 'number' || !Number.isFinite(data.radiusKm) || data.radiusKm < 5 || data.radiusKm > 500) {
    invalidLocation('Search radius must be a number from 5 to 500 kilometres.')
  }
  const filters = data.filters === undefined ? {} : data.filters
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) fail('Invalid nearby listing filters.')
  if (filters.mine === 'true') fail('Nearby search only shows eligible public donations.')
  return browseDonations(viewerId, filters, { origin, radiusKm: data.radiusKm })
}

module.exports = { createDonation, editDonation, cancelDonation, getDonation, browseDonations, browseNearbyDonations }
