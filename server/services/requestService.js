const mongoose = require('mongoose')
const MedicineRequest = require('../models/MedicineRequest')
const Medicine = require('../models/Medicine')
const User = require('../models/User')
const donations = require('./donationService')
const { revalidateMedicine } = require('./safetyService')

const statuses = ['Pending', 'Approved', 'Rejected', 'Cancelled', 'Completed']
const pageSize = 25

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value, label = 'request') {
  if (!mongoose.isObjectIdOrHexString(value)) fail(`Invalid ${label} ID.`)
}

async function activeUser(userId) {
  const user = await User.findById(userId).select('firstName lastName status').lean()
  if (!user || user.status !== 'active') fail('An active account is required for medicine requests.', 403)
  return user
}

function activeKey(listingId, requesterId) {
  return `${listingId}:${requesterId}`
}

function notification(recipientId, event, medicineName, quantity, createdAt) {
  const eventText = {
    Received: 'New request received',
    Approved: 'Request approved',
    Rejected: 'Request declined',
    Cancelled: 'Request cancelled',
    HandoverCompleted: 'Donation handover completed',
  }[event]
  return {
    recipientId, event, createdAt,
    message: `${eventText}: ${quantity} unit(s) of ${medicineName}.`,
  }
}

function historyEvent(action, status, actorId, createdAt) {
  return { action, status, actorId, createdAt }
}

function displayName(user) {
  return user ? [user.firstName, user.lastName].filter(Boolean).join(' ') || 'MediCycle member' : 'Unavailable account'
}

async function presentRequests(records, viewerId) {
  const participantIds = [...new Set(records.flatMap((item) => [String(item.requesterId), String(item.donorId)]))]
  const requestIds = records.map((item) => item._id)
  const [users, medicines] = await Promise.all([
    User.find({ _id: { $in: participantIds } }).select('firstName lastName').lean(),
    requestIds.length ? Medicine.find({ 'donationListings.reservations.requestId': { $in: requestIds } })
      .select('donationListings.reservations').lean() : [],
  ])
  const userMap = new Map(users.map((user) => [String(user._id), user]))
  const reservationMap = new Map()
  for (const medicine of medicines) {
    for (const listing of medicine.donationListings) {
      for (const reservation of listing.reservations) {
        const key = String(reservation.requestId)
        const current = reservationMap.get(key)
        if (!current || new Date(reservation.createdAt) > new Date(current.createdAt)) {
          reservationMap.set(key, reservation)
        }
      }
    }
  }
  return records.map((request) => {
    const requesterId = String(request.requesterId)
    const donorId = String(request.donorId)
    const viewerIsDonor = donorId === String(viewerId)
    const reservation = reservationMap.get(String(request._id))
    const reservationExpired = reservation?.status === 'Active' &&
      new Date(reservation.expiresAt).getTime() <= Date.now()
    const hasActiveReservation = reservation?.status === 'Active' && !reservationExpired
    return {
      _id: String(request._id), listingId: String(request.listingId), status: request.status,
      quantity: request.quantity, details: request.details,
      medicine: {
        name: request.medicine.name, genericName: request.medicine.genericName,
        strength: request.medicine.strength, form: request.medicine.form,
        expiryDate: request.medicine.expiryDate,
      },
      requester: { displayName: displayName(userMap.get(requesterId)), isYou: requesterId === String(viewerId) },
      donor: { displayName: displayName(userMap.get(donorId)), isYou: donorId === String(viewerId) },
      history: request.history.map((item) => ({
        action: item.action, status: item.status,
        actor: String(item.actorId) === String(viewerId) ? 'You' :
          String(item.actorId) === donorId ? 'Donor' : 'Recipient',
        createdAt: item.createdAt,
      })),
      notifications: request.notifications.filter((item) => String(item.recipientId) === String(viewerId))
        .map((item) => ({
          _id: String(item._id), event: item.event, message: item.message,
          readAt: item.readAt, createdAt: item.createdAt,
        })),
      canApprove: viewerIsDonor && request.status === 'Pending',
      canReject: viewerIsDonor && request.status === 'Pending',
      canCancel: !viewerIsDonor && requesterId === String(viewerId) && request.status === 'Pending',
      reservation: reservation ? {
        _id: String(reservation._id), status: reservationExpired ? 'Expired' : reservation.status,
        expiresAt: reservation.expiresAt,
        releaseReason: reservationExpired ? 'Expired' : reservation.releaseReason || null,
        handover: reservation.handovers?.length ? (() => {
          const current = reservation.handovers[reservation.handovers.length - 1]
          return { _id: String(current._id), status: current.status, expiresAt: current.expiresAt }
        })() : null,
      } : null,
      canReserve: requesterId === String(viewerId) && request.status === 'Approved' && !hasActiveReservation,
      createdAt: request.createdAt, updatedAt: request.updatedAt,
    }
  })
}

async function createRequest(requesterId, data) {
  await activeUser(requesterId)
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['listingId', 'quantity', 'details'].includes(key))) {
    fail('Unsupported request fields.')
  }
  validateId(data.listingId, 'listing')
  if (!Number.isSafeInteger(data.quantity) || data.quantity <= 0) fail('Requested quantity must be a positive whole number.')
  if (data.details !== undefined &&
      (typeof data.details !== 'string' || data.details.trim().length > 1000)) {
    fail('Request details must be text of at most 1000 characters.')
  }

  const listing = await donations.getDonation(data.listingId, requesterId)
  if (listing.canManage) fail('You cannot request your own donation listing.', 403)
  if (listing.status !== 'Active' || !listing.safety.eligible) {
    fail('This donation is no longer available for requests. Refresh its safety and availability status.', 409)
  }
  if (data.quantity > listing.availableQuantity) fail('Requested quantity exceeds the currently available, unreserved listing quantity.')

  // Recheck the authoritative inventory, donor, and recall registry immediately before recording.
  await revalidateMedicine(listing.medicine._id, {
    quantity: data.quantity, unusedConfirmed: listing.unusedConfirmed, stage: 'request',
  })
  const latest = await donations.getDonation(data.listingId, requesterId)
  if (latest.status !== 'Active' || !latest.safety.eligible || data.quantity > latest.availableQuantity) {
    fail('Donation availability or safety changed. Refresh the listing before requesting.', 409)
  }
  await revalidateMedicine(latest.medicine._id, {
    quantity: data.quantity, unusedConfirmed: latest.unusedConfirmed, stage: 'request',
  })

  const sourceMedicine = await Medicine.findOne({ 'donationListings._id': data.listingId })
    .select('userId').lean()
  if (!sourceMedicine || String(sourceMedicine.userId) === String(requesterId)) {
    fail('Donation listing is no longer available to request.', 409)
  }
  const createdAt = new Date()
  const request = new MedicineRequest({
    listingId: data.listingId,
    medicineId: latest.medicine._id,
    requesterId,
    donorId: sourceMedicine.userId,
    medicine: {
      name: latest.medicine.name, genericName: latest.medicine.genericName || '',
      strength: latest.medicine.strength || '', form: latest.medicine.form || '',
      expiryDate: latest.medicine.expiryDate,
    },
    quantity: data.quantity,
    details: (data.details || '').trim(),
    status: 'Pending',
    activeKey: activeKey(data.listingId, requesterId),
    history: [historyEvent('Submitted', 'Pending', requesterId, createdAt)],
    notifications: [notification(
      sourceMedicine.userId, 'Received', latest.medicine.name, data.quantity, createdAt
    )],
  })
  try {
    await request.save()
  } catch (error) {
    if (error.code === 11000) fail('You already have an active request for this listing.', 409)
    throw error
  }
  return (await presentRequests([request.toObject()], requesterId))[0]
}

function parsePage(page) {
  if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) fail('Invalid request page.')
  return Number(page)
}

async function listRequests(viewerId, filters = {}) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      Object.keys(filters).some((key) => !['scope', 'status', 'page'].includes(key))) {
    fail('Unsupported request filters.')
  }
  const scope = filters.scope || 'all'
  if (!['all', 'incoming', 'outgoing'].includes(scope)) fail('Invalid request scope.')
  if (filters.status && !statuses.includes(filters.status)) fail('Invalid request status.')
  const page = parsePage(filters.page || '1')
  const participants = scope === 'incoming' ? { donorId: viewerId }
    : scope === 'outgoing' ? { requesterId: viewerId }
      : { $or: [{ donorId: viewerId }, { requesterId: viewerId }] }
  const query = filters.status ? { ...participants, status: filters.status } : participants
  const [records, total] = await Promise.all([
    MedicineRequest.find(query).sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * pageSize).limit(pageSize).lean(),
    MedicineRequest.countDocuments(query),
  ])
  return { page, pageSize, total, requests: await presentRequests(records, viewerId) }
}

async function getRequest(requestId, viewerId) {
  validateId(requestId)
  const request = await MedicineRequest.findOne({
    _id: requestId, $or: [{ requesterId: viewerId }, { donorId: viewerId }],
  }).lean()
  if (!request) fail('Medicine request not found.', 404)
  return (await presentRequests([request], viewerId))[0]
}

async function transitionRequest(requestId, actorId, action) {
  validateId(requestId)
  const actor = await activeUser(actorId)
  const request = await MedicineRequest.findById(requestId).select('+activeKey').lean()
  if (!request) fail('Medicine request not found.', 404)
  const donorAction = action === 'Approved' || action === 'Rejected'
  if ((donorAction && String(request.donorId) !== String(actorId)) ||
      (action === 'Cancelled' && String(request.requesterId) !== String(actorId))) {
    fail('You are not allowed to perform this action on the request.', 403)
  }
  if (request.status !== 'Pending') fail(`A ${request.status.toLowerCase()} request cannot be changed.`, 409)
  if (action === 'Approved') {
    const listing = await donations.getDonation(request.listingId, actorId)
    if (listing.status !== 'Active' || !listing.safety.eligible || request.quantity > listing.availableQuantity) {
      fail('This donation is no longer eligible or has insufficient listed quantity. The request cannot be approved.', 409)
    }
    const recipient = await User.findById(request.requesterId).select('status').lean()
    if (!recipient || recipient.status !== 'active') fail('An active recipient account is required to approve this request.', 409)
    await revalidateMedicine(request.medicineId, {
      quantity: request.quantity, unusedConfirmed: listing.unusedConfirmed, stage: 'request',
    })
  }
  const status = action === 'Approved' ? 'Approved' : action === 'Rejected' ? 'Rejected' : 'Cancelled'
  const now = new Date()
  const recipientId = donorAction ? request.requesterId : request.donorId
  const updated = await MedicineRequest.findOneAndUpdate({
    _id: request._id, __v: request.__v, status: 'Pending',
    [donorAction ? 'donorId' : 'requesterId']: actorId,
  }, {
    $set: { status },
    $push: {
      history: historyEvent(action, status, actorId, now),
      notifications: notification(recipientId, status, request.medicine.name, request.quantity, now),
    },
    ...(status !== 'Approved' ? { $unset: { activeKey: 1 } } : {}),
    $inc: { __v: 1 },
  }, { returnDocument: 'after', runValidators: true }).lean()
  if (!updated) fail('Request changed while you were acting. Refresh its current status.', 409)
  return (await presentRequests([updated], actorId))[0]
}

async function getRequestNotifications(viewerId, { page = '1', unread = 'false' } = {}) {
  const pageNumber = parsePage(page)
  if (!['true', 'false'].includes(unread)) fail('Invalid unread notification filter.')
  const recipientMatch = { 'notifications.recipientId': new mongoose.Types.ObjectId(viewerId) }
  const pipeline = [
    { $match: recipientMatch },
    { $unwind: '$notifications' },
    { $match: { 'notifications.recipientId': new mongoose.Types.ObjectId(viewerId) } },
    { $facet: {
      records: [
        ...(unread === 'true' ? [{ $match: { 'notifications.readAt': null } }] : []),
        { $sort: { 'notifications.createdAt': -1, _id: -1 } },
        { $skip: (pageNumber - 1) * pageSize }, { $limit: pageSize },
        { $project: {
          _id: '$notifications._id', requestId: '$_id', event: '$notifications.event',
          message: '$notifications.message', readAt: '$notifications.readAt',
          createdAt: '$notifications.createdAt', status: '$status',
          listingId: '$listingId', medicine: '$medicine', quantity: '$quantity',
        } },
      ],
      total: [
        ...(unread === 'true' ? [{ $match: { 'notifications.readAt': null } }] : []),
        { $count: 'value' },
      ],
      unread: [{ $match: { 'notifications.readAt': null } }, { $count: 'value' }],
    } },
  ]
  const [result] = await MedicineRequest.aggregate(pipeline)
  return {
    page: pageNumber, pageSize,
    total: result.total[0]?.value || 0, unread: result.unread[0]?.value || 0,
    notifications: result.records.map((item) => ({
      _id: String(item._id), requestId: String(item.requestId), event: item.event,
      message: item.message, readAt: item.readAt, createdAt: item.createdAt,
      status: item.status, listingId: String(item.listingId), medicine: item.medicine, quantity: item.quantity,
    })),
  }
}

async function markRequestNotificationRead(notificationId, viewerId) {
  validateId(notificationId, 'notification')
  const request = await MedicineRequest.findOne({
    'notifications._id': notificationId, 'notifications.recipientId': viewerId,
  }).select('_id notifications').lean()
  if (!request) fail('Request notification not found.', 404)
  const current = request.notifications.find((item) =>
    String(item._id) === String(notificationId) && String(item.recipientId) === String(viewerId))
  if (!current.readAt) {
    await MedicineRequest.updateOne(
      { _id: request._id, notifications: { $elemMatch: { _id: notificationId, recipientId: viewerId, readAt: null } } },
      { $set: { 'notifications.$[item].readAt': new Date() } },
      { arrayFilters: [{ 'item._id': notificationId, 'item.recipientId': viewerId, 'item.readAt': null }] }
    )
  }
  return { read: true }
}

module.exports = {
  createRequest, listRequests, getRequest, transitionRequest,
  getRequestNotifications, markRequestNotificationRead,
}
