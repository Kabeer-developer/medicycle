const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const User = require('../models/User')
const { evaluateSafety } = require('../utils/safety')
const { getListingState } = require('../utils/donations')
const { activeReservations, availableQuantity } = require('../utils/reservations')
const { revalidateMedicine } = require('./safetyService')
const recallRegistry = require('./recallRegistry')
const backgroundJobMonitor = require('./backgroundJobMonitor')

const RESERVATION_DURATION_MS = 48 * 60 * 60 * 1000
const pageSize = 25
const medicineFields = 'userId name genericName strength form manufacturer batchNumber expiryDate packagingCondition quantity availableForDonation safetyReview donationListings __v'
const statuses = ['Active', 'Cancelled', 'Completed', 'Expired', 'Invalidated']

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) fail(`Invalid ${label} ID.`)
}

async function activeUser(userId) {
  const user = await User.findById(userId).select('firstName lastName status').lean()
  if (!user || user.status !== 'active') fail('An active account is required for reservations.', 403)
  return user
}

function actorType(viewerId, requesterId, donorId) {
  return String(viewerId) === String(requesterId) ? 'Recipient'
    : String(viewerId) === String(donorId) ? 'Donor' : null
}

function findListing(medicine, listingId) {
  return medicine.donationListings.find((item) => String(item._id) === String(listingId))
}

function findReservation(medicine, reservationId) {
  for (const listing of medicine.donationListings) {
    const reservation = listing.reservations.find((item) => String(item._id) === String(reservationId))
    if (reservation) return { listing, reservation }
  }
  return null
}

async function expireReservationsForMedicine(medicineId, now = new Date()) {
  let expired = 0
  while (true) {
    const medicine = await Medicine.findById(medicineId).select('_id __v donationListings').lean()
    if (!medicine) return expired
    const target = medicine.donationListings.flatMap((listing) =>
      listing.reservations.map((reservation) => ({ listing, reservation }))
    ).find(({ reservation }) =>
      reservation.status === 'Active' && new Date(reservation.expiresAt).getTime() <= now.getTime()
    )
    if (!target) return expired
    const event = { action: 'Expired', status: 'Expired', actorType: 'System', createdAt: now }
    const updated = await Medicine.findOneAndUpdate({
      _id: medicine._id, __v: medicine.__v,
      donationListings: { $elemMatch: {
        _id: target.listing._id,
        reservations: { $elemMatch: { _id: target.reservation._id, status: 'Active', expiresAt: { $lte: now } } },
      } },
    }, {
      $set: {
        'donationListings.$[listing].reservations.$[reservation].status': 'Expired',
        'donationListings.$[listing].reservations.$[reservation].endedAt': now,
        'donationListings.$[listing].reservations.$[reservation].releaseReason': 'Expired',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].status': 'Expired',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrTokenHash': null,
      },
      $push: {
        'donationListings.$[listing].reservations.$[reservation].history': event,
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
          action: 'Expired', status: 'Expired', actorType: 'System', createdAt: now,
        },
      },
      $inc: { __v: 1 },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': target.listing._id },
        { 'reservation._id': target.reservation._id, 'reservation.status': 'Active', 'reservation.expiresAt': { $lte: now } },
        { 'handover.status': { $in: ['Initiated', 'Scanned', 'DonorConfirmed'] } },
      ],
    })
    if (updated) expired += 1
  }
}

async function reconcileReservationsForMedicine(medicineId, now = new Date()) {
  validateId(String(medicineId), 'medicine')
  await expireReservationsForMedicine(medicineId, now)
  while (true) {
    const medicine = await Medicine.findById(medicineId).select(medicineFields).lean()
    if (!medicine) return
    const donor = await User.findById(medicine.userId).select('status').lean()
    const recalls = await recallRegistry.loadRecallRegistry()
    let target
    for (const listing of medicine.donationListings) {
      for (const reservation of listing.reservations) {
        if (reservation.status !== 'Active') continue
        const listingState = getListingState(medicine, listing, donor?.status === 'active', now, recalls)
        const safety = evaluateSafety(medicine, {
          quantity: reservation.quantity, unusedConfirmed: listing.unusedConfirmed,
          stage: 'reservation', donorActive: donor?.status === 'active', now, recalls,
        })
        if (listingState.status !== 'Active' || !safety.eligible) {
          target = { listing, reservation }
          break
        }
      }
      if (target) break
    }
    if (!target) return
    const event = { action: 'Invalidated', status: 'Invalidated', actorType: 'System', createdAt: now }
    const updated = await Medicine.findOneAndUpdate({
      _id: medicine._id, __v: medicine.__v,
      donationListings: { $elemMatch: {
        _id: target.listing._id,
        reservations: { $elemMatch: { _id: target.reservation._id, status: 'Active' } },
      } },
    }, {
      $set: {
        'donationListings.$[listing].reservations.$[reservation].status': 'Invalidated',
        'donationListings.$[listing].reservations.$[reservation].endedAt': now,
        'donationListings.$[listing].reservations.$[reservation].releaseReason': 'SafetyChanged',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].status': 'Invalidated',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrTokenHash': null,
      },
      $push: {
        'donationListings.$[listing].reservations.$[reservation].history': event,
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
          action: 'Invalidated', status: 'Invalidated', actorType: 'System', createdAt: now,
        },
      },
      $inc: { __v: 1 },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': target.listing._id },
        { 'reservation._id': target.reservation._id, 'reservation.status': 'Active' },
        { 'handover.status': { $in: ['Initiated', 'Scanned', 'DonorConfirmed'] } },
      ],
    })
    if (!updated) continue
  }
}

async function reconcileAllReservations(now = new Date(), { failOnError = false } = {}) {
  const medicineIds = await Medicine.distinct('_id', { 'donationListings.reservations.status': 'Active' })
  for (const medicineId of medicineIds) {
    try {
      await reconcileReservationsForMedicine(String(medicineId), now)
    } catch (error) {
      console.error(`Reservation reconciliation failed for medicine ${medicineId}: ${error.message}`)
      if (failOnError) throw error
    }
  }
}

function presentReservation(medicine, listing, reservation, request, donor, requester, viewerId, now, recalls) {
  const safety = evaluateSafety(medicine, {
    quantity: reservation.quantity, unusedConfirmed: listing.unusedConfirmed,
    stage: 'reservation', donorActive: donor?.status === 'active', now, recalls,
  })
  return {
    _id: String(reservation._id), requestId: String(reservation.requestId),
    listingId: String(listing._id), status: reservation.status,
    releaseReason: reservation.releaseReason || null,
    quantity: reservation.quantity, listingQuantity: listing.quantity,
    reservedQuantity: listing.reservations.filter((item) =>
      item.status === 'Active' && new Date(item.expiresAt).getTime() > now.getTime()
    ).reduce((total, item) => total + item.quantity, 0),
    availableQuantity: availableQuantity(listing, now),
    createdAt: reservation.createdAt, expiresAt: reservation.expiresAt, endedAt: reservation.endedAt,
    history: reservation.history.map((item) => ({
      action: item.action, status: item.status, actor: item.actorType, createdAt: item.createdAt,
    })),
    request: { status: request.status, details: request.details },
    medicine: {
      name: medicine.name, genericName: medicine.genericName || '',
      strength: medicine.strength || '', form: medicine.form || '',
      expiryDate: medicine.expiryDate,
    },
    donor: { displayName: [donor?.firstName, donor?.lastName].filter(Boolean).join(' ') || 'MediCycle donor' },
    requester: { displayName: [requester?.firstName, requester?.lastName].filter(Boolean).join(' ') || 'MediCycle member' },
    safety: { outcome: safety.outcome, reasons: safety.reasons },
    canCancel: reservation.status === 'Active' &&
      [String(request.requesterId), String(request.donorId)].includes(String(viewerId)),
    canInitiateHandover: reservation.status === 'Active' && request.status === 'Approved' &&
      String(medicine.userId) === String(viewerId),
  }
}

async function loadReservationContext(medicine, listing, reservation, viewerId) {
  const request = await MedicineRequest.findOne({
    _id: reservation.requestId,
    $or: [{ requesterId: viewerId }, { donorId: viewerId }],
  }).lean()
  if (!request) return null
  const [donor, requester, recalls] = await Promise.all([
    User.findById(medicine.userId).select('firstName lastName status').lean(),
    User.findById(request.requesterId).select('firstName lastName').lean(),
    recallRegistry.loadRecallRegistry(),
  ])
  return presentReservation(medicine, listing, reservation, request, donor, requester, viewerId, new Date(), recalls)
}

async function listReservations(viewerId, filters = {}) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      Object.keys(filters).some((key) => !['scope', 'status', 'page'].includes(key))) fail('Unsupported reservation filters.')
  const scope = filters.scope || 'outgoing'
  if (!['outgoing', 'incoming', 'all'].includes(scope)) fail('Invalid reservation scope.')
  if (filters.status && !statuses.includes(filters.status)) fail('Invalid reservation status.')
  if (typeof (filters.page || '1') !== 'string' || !/^[1-9]\d{0,5}$/.test(filters.page || '1')) {
    fail('Invalid reservation page.')
  }
  const page = Number(filters.page || '1')
  await reconcileAllReservations(new Date(), { failOnError: true })
  const viewer = new mongoose.Types.ObjectId(viewerId)
  const scopeQuery = scope === 'outgoing' ? { 'donationListings.reservations.requesterId': viewer }
    : scope === 'incoming' ? { userId: viewer, 'donationListings.reservations.0': { $exists: true } }
      : { $or: [{ 'donationListings.reservations.requesterId': viewer }, { userId: viewer, 'donationListings.reservations.0': { $exists: true } }] }
  const reservationMatch = scope === 'outgoing' ? { 'donationListings.reservations.requesterId': viewer }
    : scope === 'incoming' ? { userId: viewer }
      : { $or: [{ 'donationListings.reservations.requesterId': viewer }, { userId: viewer }] }
  const pipeline = [
    { $match: scopeQuery },
    { $set: { donationListings: {
      $map: {
        input: '$donationListings', as: 'listing',
        in: { $mergeObjects: ['$$listing', { reservationsSnapshot: '$$listing.reservations' }] },
      },
    } } },
    { $unwind: '$donationListings' },
    { $unwind: '$donationListings.reservations' },
    { $match: {
      ...reservationMatch,
      ...(filters.status ? { 'donationListings.reservations.status': filters.status } : {}),
    } },
    { $sort: { 'donationListings.reservations.createdAt': -1, _id: 1 } },
    { $facet: {
      records: [
        { $skip: (page - 1) * pageSize }, { $limit: pageSize },
        { $project: {
          medicine: {
            _id: '$_id', userId: '$userId', name: '$name', genericName: '$genericName',
            strength: '$strength', form: '$form', manufacturer: '$manufacturer',
            batchNumber: '$batchNumber', expiryDate: '$expiryDate',
            packagingCondition: '$packagingCondition', quantity: '$quantity',
            availableForDonation: '$availableForDonation', safetyReview: '$safetyReview',
          },
          listing: { $mergeObjects: [
            '$donationListings', { reservations: '$donationListings.reservationsSnapshot' },
          ] },
          reservation: '$donationListings.reservations',
        } },
      ],
      total: [{ $count: 'value' }],
    } },
  ]
  const [result] = await Medicine.aggregate(pipeline)
  const presented = (await Promise.all(result.records.map(({ medicine, listing, reservation }) =>
    loadReservationContext(medicine, listing, reservation, viewerId)
  ))).filter(Boolean).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt) || a._id.localeCompare(b._id))
  const total = result.total[0]?.value || 0
  return {
    page, pageSize, total,
    reservations: presented.slice((page - 1) * pageSize, page * pageSize),
  }
}

async function reserveApprovedRequest(requestId, requesterId) {
  validateId(requestId, 'request')
  await activeUser(requesterId)
  const request = await MedicineRequest.findById(requestId).lean()
  if (!request) fail('Medicine request not found.', 404)
  if (String(request.requesterId) !== String(requesterId)) fail('Only the requesting recipient can reserve this request.', 403)
  if (request.status !== 'Approved') fail('Only a donor-approved request can be reserved.', 409)

  await reconcileReservationsForMedicine(String(request.medicineId))
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const medicine = await Medicine.findById(request.medicineId).select(medicineFields).lean()
    if (!medicine) fail('Medicine inventory no longer exists.', 404)
    const listing = findListing(medicine, request.listingId)
    if (!listing || listing.status !== 'Active') fail('The donation listing is no longer active.', 409)
    if (listing.organizationId) {
      const organization = await Organization.findOne({
        _id: listing.organizationId, ownerId: medicine.userId,
        status: 'Active', verificationStatus: 'Verified',
      }).select('_id').lean()
      if (!organization) fail('Organization verification or status no longer permits reservation.', 409)
    }
    const now = new Date()
    const donor = await User.findById(medicine.userId).select('status').lean()
    const recalls = await recallRegistry.loadRecallRegistry()
    const listingState = getListingState(medicine, listing, donor?.status === 'active', now, recalls)
    if (listingState.status !== 'Active') fail('The donation is no longer safety-eligible for reservation.', 409)
    const available = availableQuantity(listing, now)
    if (request.quantity > available) fail(`Only ${available} unreserved unit(s) remain.`, 409)
    if (activeReservations(listing, now).some((item) => String(item.requestId) === String(request._id))) {
      fail('This request already has an active reservation.', 409)
    }
    const safety = await revalidateMedicine(String(medicine._id), {
      quantity: request.quantity, unusedConfirmed: listing.unusedConfirmed, stage: 'reservation',
    })
    if (safety.version !== medicine.__v) continue

    const reservationId = new mongoose.Types.ObjectId()
    const reservation = {
      _id: reservationId, requestId: request._id, requesterId,
      quantity: request.quantity, status: 'Active',
      createdAt: now, expiresAt: new Date(now.getTime() + RESERVATION_DURATION_MS),
      endedAt: null, releaseReason: null,
      history: [{ action: 'Reserved', status: 'Active', actorType: 'Recipient', createdAt: now }],
    }
    const updated = await Medicine.findOneAndUpdate({
      _id: medicine._id, __v: medicine.__v,
      donationListings: { $elemMatch: {
        _id: listing._id, status: 'Active',
        reservations: { $not: { $elemMatch: { requestId: request._id, status: 'Active' } } },
      } },
    }, {
      $push: { 'donationListings.$.reservations': reservation },
      $inc: { __v: 1 },
    }, { returnDocument: 'after', runValidators: true }).lean()
    if (!updated) continue
    const updatedListing = findListing(updated, listing._id)
    const updatedReservation = updatedListing.reservations.find((item) => item._id.equals(reservationId))
    const recipients = await Promise.all([
      User.findById(updated.userId).select('firstName lastName status').lean(),
      User.findById(request.requesterId).select('firstName lastName').lean(),
    ])
    const currentRecalls = await recallRegistry.loadRecallRegistry()
    return presentReservation(updated, updatedListing, updatedReservation, request,
      recipients[0], recipients[1], requesterId, new Date(), currentRecalls)
  }
  fail('Inventory changed during reservation. Refresh availability and try again.', 409)
}

async function cancelReservation(reservationId, actorId) {
  validateId(reservationId, 'reservation')
  await activeUser(actorId)
  let medicine = await Medicine.findOne({ 'donationListings.reservations._id': reservationId })
    .select(medicineFields).lean()
  if (!medicine) fail('Reservation not found.', 404)
  const found = findReservation(medicine, reservationId)
  const type = actorType(actorId, found.reservation.requesterId, medicine.userId)
  if (!type) fail('Only the recipient or donor can cancel this reservation.', 403)
  await reconcileReservationsForMedicine(String(medicine._id))
  medicine = await Medicine.findById(medicine._id).select(medicineFields).lean()
  const current = findReservation(medicine, reservationId)
  if (!current) fail('Reservation not found.', 404)
  if (current.reservation.status === 'Cancelled') {
    const request = await MedicineRequest.findOne({
      _id: current.reservation.requestId,
      $or: [{ requesterId: actorId }, { donorId: actorId }],
    }).lean()
    const [donor, requester, recalls] = await Promise.all([
      User.findById(medicine.userId).select('firstName lastName status').lean(),
      User.findById(current.reservation.requesterId).select('firstName lastName').lean(),
      recallRegistry.loadRecallRegistry(),
    ])
    return presentReservation(medicine, current.listing, current.reservation, request, donor, requester, actorId, new Date(), recalls)
  }
  if (current.reservation.status !== 'Active') fail(`A ${current.reservation.status.toLowerCase()} reservation cannot be cancelled.`, 409)
  const now = new Date()
  if ((current.reservation.handovers || []).some((handover) =>
    ['Initiated', 'Scanned', 'DonorConfirmed'].includes(handover.status) &&
    new Date(handover.expiresAt).getTime() > now.getTime()
  )) fail('An active handover must expire before its reservation can be cancelled.', 409)
  const updated = await Medicine.findOneAndUpdate({
    _id: medicine._id, __v: medicine.__v,
    donationListings: { $elemMatch: {
      _id: current.listing._id,
      reservations: { $elemMatch: { _id: current.reservation._id, status: 'Active', expiresAt: { $gt: now } } },
    } },
  }, {
    $set: {
      'donationListings.$[listing].reservations.$[reservation].status': 'Cancelled',
      'donationListings.$[listing].reservations.$[reservation].endedAt': now,
      'donationListings.$[listing].reservations.$[reservation].releaseReason': 'UserCancelled',
    },
    $push: {
      'donationListings.$[listing].reservations.$[reservation].history': {
        action: 'Cancelled', status: 'Cancelled', actorType: type, createdAt: now,
      },
    },
    $inc: { __v: 1 },
  }, {
    returnDocument: 'after', runValidators: true,
    arrayFilters: [
      { 'listing._id': current.listing._id },
      { 'reservation._id': current.reservation._id, 'reservation.status': 'Active', 'reservation.expiresAt': { $gt: now } },
    ],
  }).lean()
  if (!updated) fail('Reservation changed or expired while cancelling. Refresh its current status.', 409)
  const listing = findListing(updated, current.listing._id)
  const reservation = listing.reservations.find((item) => item._id.equals(current.reservation._id))
  const request = await MedicineRequest.findOne({
    _id: reservation.requestId, $or: [{ requesterId: actorId }, { donorId: actorId }],
  }).lean()
  const [donor, requester, recalls] = await Promise.all([
    User.findById(updated.userId).select('firstName lastName status').lean(),
    User.findById(reservation.requesterId).select('firstName lastName').lean(),
    recallRegistry.loadRecallRegistry(),
  ])
  return presentReservation(updated, listing, reservation, request, donor, requester, actorId, new Date(), recalls)
}

function startReservationMonitor() {
  const jobName = 'reservation-monitor'
  const intervalMs = 60 * 1000
  backgroundJobMonitor.registerJob(jobName, intervalMs)
  let activeRun = null
  const run = () => {
    if (activeRun) return activeRun
    activeRun = backgroundJobMonitor.runJob(jobName, () => reconcileAllReservations())
      .catch((error) => console.error(`Reservation monitoring failed: ${error.message}`))
      .finally(() => { activeRun = null })
    return activeRun
  }
  const timer = setInterval(run, 60 * 1000)
  timer.unref()
  run()
  return async () => {
    clearInterval(timer)
    if (activeRun) await activeRun
    backgroundJobMonitor.stopJob(jobName)
  }
}

module.exports = {
  RESERVATION_DURATION_MS, expireReservationsForMedicine, reconcileReservationsForMedicine,
  reconcileAllReservations, listReservations, reserveApprovedRequest,
  cancelReservation, startReservationMonitor,
}
