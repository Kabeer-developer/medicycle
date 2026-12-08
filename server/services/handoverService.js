const crypto = require('node:crypto')
const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Review = require('../models/Review')
const Organization = require('../models/Organization')
const User = require('../models/User')
const { getListingState } = require('../utils/donations')
const { revalidateMedicine } = require('./safetyService')
const recallRegistry = require('./recallRegistry')

const QR_TOKEN_TTL_MS = 5 * 60 * 1000
const HANDOVER_TTL_MS = 30 * 60 * 1000
const pageSize = 25
const medicineFields = 'userId name genericName strength form manufacturer batchNumber expiryDate packagingCondition quantity availableForDonation safetyReview donationListings __v'
const handoverStatuses = ['Initiated', 'Scanned', 'DonorConfirmed', 'Completed', 'Expired', 'Invalidated']

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) fail(`Invalid ${label} ID.`)
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function safeHashEqual(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string' ||
      !/^[a-f0-9]{64}$/.test(actual) || !/^[a-f0-9]{64}$/.test(expected)) return false
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'))
}

function findReservation(medicine, reservationId) {
  for (const listing of medicine.donationListings || []) {
    const reservation = listing.reservations.find((item) => String(item._id) === String(reservationId))
    if (reservation) return { listing, reservation }
  }
  return null
}

function findHandover(medicine, handoverId) {
  for (const listing of medicine.donationListings || []) {
    for (const reservation of listing.reservations || []) {
      const handover = (reservation.handovers || []).find((item) => String(item._id) === String(handoverId))
      if (handover) return { listing, reservation, handover }
    }
  }
  return null
}

async function activeUser(userId) {
  const user = await User.findById(userId).select('firstName lastName status').lean()
  if (!user || user.status !== 'active') fail('An active account is required to complete a handover.', 403)
  return user
}

async function loadReservationContext(reservationId) {
  const medicine = await Medicine.findOne({ 'donationListings.reservations._id': reservationId })
    .select(medicineFields).lean()
  if (!medicine) fail('Reservation not found.', 404)
  const found = findReservation(medicine, reservationId)
  if (!found) fail('Reservation not found.', 404)
  const request = await MedicineRequest.findById(found.reservation.requestId).lean()
  if (!request) fail('The request associated with this reservation no longer exists.', 409)
  return { medicine, ...found, request }
}

async function loadHandoverContext(handoverId, viewerId, includeTokenHash = false) {
  const query = Medicine.findOne({ 'donationListings.reservations.handovers._id': handoverId })
  if (includeTokenHash) query.select('+donationListings.reservations.handovers.qrTokenHash')
  else query.select(medicineFields)
  const medicine = await query.lean()
  if (!medicine) fail('Handover not found.', 404)
  const found = findHandover(medicine, handoverId)
  if (!found) fail('Handover not found.', 404)
  const isDonor = String(medicine.userId) === String(viewerId)
  const isRecipient = String(found.reservation.requesterId) === String(viewerId)
  if (!isDonor && !isRecipient) fail('Handover not found.', 404)
  const request = await MedicineRequest.findOne({
    _id: found.reservation.requestId,
    donorId: medicine.userId,
    requesterId: found.reservation.requesterId,
  }).lean()
  if (!request) fail('Handover not found.', 404)
  return { medicine, ...found, request, isDonor, isRecipient }
}

async function assertEligible(context, now = new Date()) {
  const { medicine, listing, reservation, request } = context
  if (String(request.medicineId) !== String(medicine._id) ||
      String(request.listingId) !== String(listing._id) ||
      String(request.donorId) !== String(medicine.userId) ||
      String(request.requesterId) !== String(reservation.requesterId) ||
      request.quantity !== reservation.quantity) {
    fail('The reservation does not match its approved donation request.', 409)
  }
  if (request.status !== 'Approved') fail('Only an approved request can be handed over.', 409)
  if (reservation.status !== 'Active' || new Date(reservation.expiresAt).getTime() <= now.getTime()) {
    fail('The reservation is no longer active.', 409)
  }
  if (listing.status !== 'Active' || listing.quantity < reservation.quantity || medicine.quantity < reservation.quantity) {
    fail('The reserved medicine is no longer available for handover.', 409)
  }
  const [donor, recipient, recalls] = await Promise.all([
    User.findById(medicine.userId).select('status').lean(),
    User.findById(reservation.requesterId).select('status').lean(),
    recallRegistry.loadRecallRegistry(),
  ])
  if (donor?.status !== 'active' || recipient?.status !== 'active') {
    fail('Both donor and recipient accounts must be active.', 409)
  }
  const listingState = getListingState(medicine, listing, true, now, recalls)
  if (listingState.status !== 'Active') fail('The donation is no longer eligible for handover.', 409)
  const safety = await revalidateMedicine(String(medicine._id), {
    quantity: reservation.quantity, unusedConfirmed: listing.unusedConfirmed, stage: 'reservation',
  })
  if (safety.version !== medicine.__v) fail('Medicine safety changed during handover. Refresh and retry.', 409)
  return safety
}

function actorName(user, fallback) {
  return user ? [user.firstName, user.lastName].filter(Boolean).join(' ') || fallback : fallback
}

async function presentHandover(context) {
  const { medicine, listing, reservation, handover, request, isDonor, isRecipient } = context
  const [donor, recipient] = await Promise.all([
    User.findById(medicine.userId).select('firstName lastName').lean(),
    User.findById(reservation.requesterId).select('firstName lastName').lean(),
  ])
  return {
    _id: String(handover._id),
    reservationId: String(reservation._id),
    requestId: String(request._id),
    listingId: String(listing._id),
    status: handover.status,
    quantity: reservation.quantity,
    initiatedAt: handover.initiatedAt,
    qrExpiresAt: handover.qrExpiresAt,
    scannedAt: handover.qrScannedAt,
    expiresAt: handover.expiresAt,
    donorConfirmedAt: handover.donorConfirmedAt,
    completedAt: handover.completedAt,
    medicine: {
      name: medicine.name, genericName: medicine.genericName || '',
      strength: medicine.strength || '', form: medicine.form || '',
    },
    donor: { _id: String(medicine.userId), displayName: actorName(donor, 'MediCycle donor') },
    recipient: { _id: String(reservation.requesterId), displayName: actorName(recipient, 'MediCycle member') },
    reviewTarget: isDonor
      ? { type: 'User', id: String(reservation.requesterId) }
      : isRecipient
        ? listing.organizationId
          ? { type: 'Organization', id: String(listing.organizationId) }
          : { type: 'User', id: String(medicine.userId) }
        : null,
    history: handover.history.map((item) => ({
      action: item.action, status: item.status, actor: item.actorType, createdAt: item.createdAt,
    })),
    canScan: isRecipient && handover.status === 'Initiated' &&
      new Date(handover.qrExpiresAt).getTime() > Date.now() &&
      new Date(handover.expiresAt).getTime() > Date.now(),
    canConfirm: isDonor && handover.status === 'Scanned' &&
      new Date(handover.expiresAt).getTime() > Date.now(),
    canReceive: isRecipient && handover.status === 'DonorConfirmed' &&
      new Date(handover.expiresAt).getTime() > Date.now(),
    canRefreshQr: isDonor && handover.status === 'Initiated' &&
      new Date(handover.expiresAt).getTime() > Date.now(),
  }
}

function qrResponse(context, token) {
  return presentHandover(context).then((handover) => ({
    handover,
    qrPayload: JSON.stringify({ handoverId: handover._id, token }),
  }))
}

async function markExpired(medicine, listing, reservation, handover, now = new Date()) {
  if (handover.status === 'Completed' || handover.status === 'Expired' ||
      new Date(handover.expiresAt).getTime() > now.getTime()) return false
  const updated = await Medicine.findOneAndUpdate({
    _id: medicine._id, __v: medicine.__v,
    donationListings: { $elemMatch: {
      _id: listing._id,
      reservations: { $elemMatch: {
        _id: reservation._id, status: 'Active',
        handovers: { $elemMatch: { _id: handover._id, status: { $in: ['Initiated', 'Scanned', 'DonorConfirmed'] }, expiresAt: { $lte: now } } },
      } },
    } },
  }, {
    $set: {
      'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].status': 'Expired',
      'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrTokenHash': null,
    },
    $push: {
      'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
        action: 'Expired', status: 'Expired', actorType: 'System', createdAt: now,
      },
    },
    $inc: { __v: 1 },
  }, {
    returnDocument: 'after',
    arrayFilters: [
      { 'listing._id': listing._id },
      { 'reservation._id': reservation._id, 'reservation.status': 'Active' },
      { 'handover._id': handover._id, 'handover.status': { $in: ['Initiated', 'Scanned', 'DonorConfirmed'] }, 'handover.expiresAt': { $lte: now } },
    ],
  })
  return Boolean(updated)
}

async function initiateHandover(reservationId, donorId) {
  validateId(reservationId, 'reservation')
  await activeUser(donorId)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await loadReservationContext(reservationId)
    if (String(context.medicine.userId) !== String(donorId)) fail('Only the donor can initiate this handover.', 403)
    if (context.listing.organizationId) {
      const organization = await Organization.findOne({
        _id: context.listing.organizationId, ownerId: context.medicine.userId,
        status: 'Active', verificationStatus: 'Verified',
      }).select('_id').lean()
      if (!organization) fail('Organization verification or status no longer permits handover initiation.', 409)
    }
    const now = new Date()
    await assertEligible(context, now)
    const previous = (context.reservation.handovers || []).filter((item) =>
      ['Initiated', 'Scanned', 'DonorConfirmed'].includes(item.status)
    ).at(-1)
    if (previous && new Date(previous.expiresAt).getTime() > now.getTime()) {
      if (previous.status !== 'Initiated') fail('A handover is already in progress.', 409)
      return refreshHandoverQr(String(previous._id), donorId)
    }
    if (previous) await markExpired(context.medicine, context.listing, context.reservation, previous, now)
    const token = crypto.randomBytes(32).toString('base64url')
    const handoverId = new mongoose.Types.ObjectId()
    const expiresAt = new Date(Math.min(
      now.getTime() + HANDOVER_TTL_MS,
      new Date(context.reservation.expiresAt).getTime()
    ))
    const handover = {
      _id: handoverId, status: 'Initiated', qrTokenHash: tokenHash(token),
      qrExpiresAt: new Date(Math.min(now.getTime() + QR_TOKEN_TTL_MS, expiresAt.getTime())),
      qrScannedAt: null, initiatedAt: now, expiresAt,
      donorConfirmedAt: null, completedAt: null,
      history: [{ action: 'Initiated', status: 'Initiated', actorType: 'Donor', createdAt: now }],
    }
    const updated = await Medicine.findOneAndUpdate({
      _id: context.medicine._id, __v: context.medicine.__v,
      donationListings: { $elemMatch: {
        _id: context.listing._id,
        reservations: { $elemMatch: { _id: context.reservation._id, status: 'Active', expiresAt: { $gt: now } } },
      } },
    }, {
      $push: { 'donationListings.$[listing].reservations.$[reservation].handovers': handover },
      $inc: { __v: 1 },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': context.listing._id },
        { 'reservation._id': context.reservation._id, 'reservation.status': 'Active', 'reservation.expiresAt': { $gt: now } },
      ],
    }).lean()
    if (!updated) continue
    const updatedContext = {
      ...context, medicine: updated,
      ...findHandover(updated, handoverId),
      request: context.request,
      isDonor: true, isRecipient: false,
    }
    return qrResponse(updatedContext, token)
  }
  fail('The reservation changed while initiating handover. Refresh and retry.', 409)
}

async function refreshHandoverQr(handoverId, donorId) {
  validateId(handoverId, 'handover')
  await activeUser(donorId)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await loadHandoverContext(handoverId, donorId)
    if (!context.isDonor) fail('Only the donor can refresh the handover QR code.', 403)
    const now = new Date()
    if (context.handover.status !== 'Initiated' || new Date(context.handover.expiresAt) <= now) {
      fail('This handover QR code can no longer be refreshed.', 409)
    }
    await assertEligible(context, now)
    const token = crypto.randomBytes(32).toString('base64url')
    const qrExpiresAt = new Date(Math.min(now.getTime() + QR_TOKEN_TTL_MS, new Date(context.handover.expiresAt).getTime()))
    const updated = await Medicine.findOneAndUpdate({
      _id: context.medicine._id, __v: context.medicine.__v,
      'donationListings.reservations.handovers._id': context.handover._id,
    }, {
      $set: {
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrTokenHash': tokenHash(token),
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrExpiresAt': qrExpiresAt,
      },
      $push: {
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
          action: 'QrRefreshed', status: 'Initiated', actorType: 'Donor', createdAt: now,
        },
      },
      $inc: { __v: 1 },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': context.listing._id },
        { 'reservation._id': context.reservation._id, 'reservation.status': 'Active' },
        { 'handover._id': context.handover._id, 'handover.status': 'Initiated', 'handover.expiresAt': { $gt: now } },
      ],
    }).lean()
    if (!updated) continue
    return qrResponse({ ...context, medicine: updated, ...findHandover(updated, handoverId) }, token)
  }
  fail('The handover changed while refreshing its QR code. Refresh and retry.', 409)
}

async function scanHandoverQr(handoverId, token, recipientId) {
  validateId(handoverId, 'handover')
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail('Provide a valid handover QR code.')
  await activeUser(recipientId)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await loadHandoverContext(handoverId, recipientId, true)
    if (!context.isRecipient) fail('Only the requesting recipient can scan this handover QR code.', 403)
    const now = new Date()
    if (context.handover.status !== 'Initiated') fail('This QR code has already been used or is no longer active.', 409)
    if (new Date(context.handover.expiresAt) <= now) {
      await markExpired(context.medicine, context.listing, context.reservation, context.handover, now)
      fail('This handover QR code has expired.', 410)
    }
    if (new Date(context.handover.qrExpiresAt) <= now) {
      await Medicine.updateOne({
        _id: context.medicine._id, __v: context.medicine.__v,
        'donationListings.reservations.handovers._id': context.handover._id,
      }, {
        $set: { 'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrTokenHash': null },
        $inc: { __v: 1 },
      }, {
        arrayFilters: [
          { 'listing._id': context.listing._id },
          { 'reservation._id': context.reservation._id },
          { 'handover._id': context.handover._id, 'handover.status': 'Initiated' },
        ],
      })
      fail('This QR token has expired. Ask the donor to generate a new QR code.', 410)
    }
    if (!safeHashEqual(context.handover.qrTokenHash, tokenHash(token))) {
      fail('This QR code does not match the selected handover.', 409)
    }
    await assertEligible(context, now)
    const updated = await Medicine.findOneAndUpdate({
      _id: context.medicine._id, __v: context.medicine.__v,
      donationListings: { $elemMatch: {
        _id: context.listing._id,
        reservations: { $elemMatch: {
          _id: context.reservation._id, status: 'Active', expiresAt: { $gt: now },
          handovers: { $elemMatch: {
            _id: context.handover._id, status: 'Initiated',
            qrTokenHash: context.handover.qrTokenHash,
            qrExpiresAt: { $gt: now }, expiresAt: { $gt: now },
          } },
        } },
      } },
    }, {
      $set: {
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].status': 'Scanned',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrTokenHash': null,
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].qrScannedAt': now,
      },
      $push: {
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
          action: 'Scanned', status: 'Scanned', actorType: 'Recipient', createdAt: now,
        },
      },
      $inc: { __v: 1 },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': context.listing._id },
        { 'reservation._id': context.reservation._id, 'reservation.status': 'Active', 'reservation.expiresAt': { $gt: now } },
        { 'handover._id': context.handover._id, 'handover.status': 'Initiated', 'handover.qrTokenHash': context.handover.qrTokenHash, 'handover.qrExpiresAt': { $gt: now }, 'handover.expiresAt': { $gt: now } },
      ],
    }).lean()
    if (!updated) continue
    return presentHandover({
      ...context, medicine: updated, ...findHandover(updated, handoverId),
    })
  }
  fail('The QR code was already used or the handover changed. Ask the donor to refresh it.', 409)
}

async function confirmHandover(handoverId, donorId) {
  validateId(handoverId, 'handover')
  await activeUser(donorId)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await loadHandoverContext(handoverId, donorId)
    if (!context.isDonor) fail('Only the donor can confirm this handover.', 403)
    const now = new Date()
    if (context.handover.status !== 'Scanned') fail('The recipient must scan the current QR code before donor confirmation.', 409)
    if (new Date(context.handover.expiresAt) <= now) {
      await markExpired(context.medicine, context.listing, context.reservation, context.handover, now)
      fail('This handover has expired.', 410)
    }
    await assertEligible(context, now)
    const updated = await Medicine.findOneAndUpdate({
      _id: context.medicine._id, __v: context.medicine.__v,
      'donationListings.reservations.handovers._id': context.handover._id,
    }, {
      $set: {
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].status': 'DonorConfirmed',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].donorConfirmedAt': now,
      },
      $push: {
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
          action: 'DonorConfirmed', status: 'DonorConfirmed', actorType: 'Donor', createdAt: now,
        },
      },
      $inc: { __v: 1 },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': context.listing._id },
        { 'reservation._id': context.reservation._id, 'reservation.status': 'Active', 'reservation.expiresAt': { $gt: now } },
        { 'handover._id': context.handover._id, 'handover.status': 'Scanned', 'handover.expiresAt': { $gt: now } },
      ],
    }).lean()
    if (!updated) continue
    return presentHandover({ ...context, medicine: updated, ...findHandover(updated, handoverId) })
  }
  fail('The handover changed while the donor was confirming it. Refresh and retry.', 409)
}

async function completeRequest(request, now) {
  if (request.status === 'Completed') return request
  if (request.status !== 'Approved') fail('The request is no longer approved for completion.', 409)
  const message = `Donation handover completed: ${request.quantity} unit(s) of ${request.medicine.name}.`
  const updated = await MedicineRequest.findOneAndUpdate({
    _id: request._id, __v: request.__v, status: 'Approved',
  }, {
    $set: { status: 'Completed' },
    $unset: { activeKey: 1 },
    $push: {
      history: { action: 'Completed', status: 'Completed', actorId: request.requesterId, createdAt: now },
      notifications: { $each: [
        { recipientId: request.donorId, event: 'HandoverCompleted', message, createdAt: now },
        { recipientId: request.requesterId, event: 'HandoverCompleted', message, createdAt: now },
      ] },
    },
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true }).lean()
  if (updated) return updated
  const latest = await MedicineRequest.findById(request._id).lean()
  if (latest?.status === 'Completed') return latest
  fail('Medicine was handed over, but the request status could not be synchronized. Retry to finish recording it.', 503)
}

async function receiveHandover(handoverId, recipientId) {
  validateId(handoverId, 'handover')
  await activeUser(recipientId)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const context = await loadHandoverContext(handoverId, recipientId)
    if (!context.isRecipient) fail('Only the requesting recipient can confirm receipt.', 403)
    if (context.handover.status === 'Completed') {
      await completeRequest(context.request, context.handover.completedAt || new Date())
      return presentHandover(context)
    }
    const now = new Date()
    if (context.handover.status !== 'DonorConfirmed') fail('The donor must confirm the handover before receipt.', 409)
    if (new Date(context.handover.expiresAt) <= now) {
      await markExpired(context.medicine, context.listing, context.reservation, context.handover, now)
      fail('This handover has expired.', 410)
    }
    const transactionSafety = await assertEligible(context, now)
    const quantity = context.reservation.quantity
    const listingStatus = context.listing.quantity === quantity ? 'Completed' : 'Active'
    const updated = await Medicine.findOneAndUpdate({
      _id: context.medicine._id, __v: context.medicine.__v,
      quantity: { $gte: quantity },
      donationListings: { $elemMatch: {
        _id: context.listing._id, status: 'Active', quantity: { $gte: quantity },
        reservations: { $elemMatch: {
          _id: context.reservation._id, status: 'Active', expiresAt: { $gt: now },
          handovers: { $elemMatch: { _id: context.handover._id, status: 'DonorConfirmed', expiresAt: { $gt: now } } },
        } },
      } },
    }, {
      $set: {
        'donationListings.$[listing].status': listingStatus,
        'donationListings.$[listing].reservations.$[reservation].status': 'Completed',
        'donationListings.$[listing].reservations.$[reservation].endedAt': now,
        'donationListings.$[listing].reservations.$[reservation].releaseReason': 'TransferCompleted',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].status': 'Completed',
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].completedAt': now,
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].safetyPolicyVersionAtCompletion':
          transactionSafety.safety.policyVersion,
        ...(context.medicine.quantity === quantity ? { availableForDonation: false } : {}),
      },
      $inc: {
        quantity: -quantity,
        'donationListings.$[listing].quantity': -quantity,
        __v: 1,
      },
      $push: {
        'donationListings.$[listing].reservations.$[reservation].history': {
          action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: now,
        },
        'donationListings.$[listing].reservations.$[reservation].handovers.$[handover].history': {
          action: 'Completed', status: 'Completed', actorType: 'Recipient', createdAt: now,
        },
      },
    }, {
      returnDocument: 'after', runValidators: true,
      arrayFilters: [
        { 'listing._id': context.listing._id, 'listing.status': 'Active', 'listing.quantity': { $gte: quantity } },
        { 'reservation._id': context.reservation._id, 'reservation.status': 'Active', 'reservation.expiresAt': { $gt: now } },
        { 'handover._id': context.handover._id, 'handover.status': 'DonorConfirmed', 'handover.expiresAt': { $gt: now } },
      ],
    }).lean()
    if (!updated) continue
    await completeRequest(context.request, now)
    return presentHandover({
      ...context, medicine: updated, ...findHandover(updated, handoverId),
      request: { ...context.request, status: 'Completed' },
    })
  }
  const latest = await loadHandoverContext(handoverId, recipientId)
  if (latest.handover.status === 'Completed') {
    await completeRequest(latest.request, latest.handover.completedAt || new Date())
    return presentHandover(latest)
  }
  fail('The handover changed while confirming receipt. Refresh and retry.', 409)
}

async function listHandovers(viewerId, filters = {}) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      Object.keys(filters).some((key) => !['scope', 'status', 'page'].includes(key))) fail('Unsupported handover filters.')
  const scope = filters.scope || 'all'
  if (!['all', 'incoming', 'outgoing'].includes(scope)) fail('Invalid handover scope.')
  if (filters.status && !handoverStatuses.includes(filters.status)) fail('Invalid handover status.')
  if (typeof (filters.page || '1') !== 'string' || !/^[1-9]\d{0,5}$/.test(filters.page || '1')) fail('Invalid handover page.')
  const page = Number(filters.page || '1')
  const viewer = new mongoose.Types.ObjectId(viewerId)
  const query = scope === 'incoming' ? { 'donationListings.reservations.requesterId': viewer }
    : scope === 'outgoing' ? { userId: viewer, 'donationListings.reservations.handovers.0': { $exists: true } }
      : { $or: [
        { 'donationListings.reservations.requesterId': viewer },
        { userId: viewer, 'donationListings.reservations.handovers.0': { $exists: true } },
      ] }
  const medicines = await Medicine.find(query).select(medicineFields).lean()
  const handovers = []
  for (const medicine of medicines) {
    for (const listing of medicine.donationListings || []) {
      for (const reservation of listing.reservations || []) {
        if (scope === 'incoming' && String(reservation.requesterId) !== String(viewerId)) continue
        if (scope === 'outgoing' && String(medicine.userId) !== String(viewerId)) continue
        for (const handover of reservation.handovers || []) {
          const current = handover
          if (['Initiated', 'Scanned', 'DonorConfirmed'].includes(current.status) &&
              new Date(current.expiresAt) <= new Date()) {
            const now = new Date()
            if (await markExpired(medicine, listing, reservation, current, now)) {
              current.status = 'Expired'
              current.qrTokenHash = null
              current.history.push({ action: 'Expired', status: 'Expired', actorType: 'System', createdAt: now })
              medicine.__v += 1
            }
          }
          if (filters.status && current.status !== filters.status) continue
          const request = await MedicineRequest.findOne({
            _id: reservation.requestId,
            donorId: medicine.userId,
            requesterId: reservation.requesterId,
          }).lean()
          if (!request) continue
          const isDonor = String(medicine.userId) === String(viewerId)
          const isRecipient = String(reservation.requesterId) === String(viewerId)
          handovers.push(await presentHandover({
            medicine, listing, reservation, handover: current, request, isDonor, isRecipient,
          }))
        }
      }
    }
  }
  handovers.sort((a, b) => new Date(b.initiatedAt) - new Date(a.initiatedAt) || a._id.localeCompare(b._id))
  const total = handovers.length
  const pageHandovers = handovers.slice((page - 1) * pageSize, page * pageSize)
  const reviews = pageHandovers.length ? await Review.find({
    handoverId: { $in: pageHandovers.map((item) => item._id) }, reviewerId: viewer,
  }).select('handoverId status moderationReason').lean() : []
  const reviewsByHandover = new Map(reviews.map((review) => [String(review.handoverId), review]))
  return {
    page, pageSize, total,
    handovers: pageHandovers.map((handover) => {
      const review = reviewsByHandover.get(handover._id)
      return {
        ...handover,
        reviewStatus: review?.status || null,
        reviewModerationReason: review?.moderationReason || '',
      }
    }),
  }
}

module.exports = {
  QR_TOKEN_TTL_MS, HANDOVER_TTL_MS, initiateHandover, refreshHandoverQr,
  scanHandoverQr, confirmHandover, receiveHandover, listHandovers,
}
