const mongoose = require('mongoose')
const ExpiryReminder = require('../models/ExpiryReminder')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Notification = require('../models/Notification')
const Organization = require('../models/Organization')
const RecallNotification = require('../models/RecallNotification')
const User = require('../models/User')
const { monitorExpiry } = require('./expiryService')
const { syncUserNotifications: syncRecallNotificationsForUser } = require('./recallService')

const categories = ['expiry', 'donation', 'request', 'reservation', 'handover', 'recall', 'organization', 'account']
const pageSize = 20

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value, label = 'notification') {
  if (!mongoose.isObjectIdOrHexString(value)) fail(`Invalid ${label} ID.`)
}

function parsePage(value = '1') {
  if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value)) fail('Invalid notification page.')
  return Number(value)
}

function formatName(medicine) {
  return medicine.name || 'Medicine'
}

function sourceNotification(userId, item) {
  return { userId, readAt: null, ...item }
}

function requestNotification(userId, request, notification) {
  const role = String(request.donorId) === String(userId) ? 'incoming' : 'outgoing'
  const common = {
    userId, sourceType: 'MedicineRequest', sourceId: String(notification._id),
    sourceParentId: String(request._id), createdAt: notification.createdAt,
    message: notification.message, readAt: notification.readAt,
  }
  if (notification.event === 'HandoverCompleted') {
    return {
      ...common, category: 'handover', type: 'HandoverCompleted',
      title: 'Donation handover completed', targetPath: '/handovers',
      dedupeKey: `handover-completed:${request._id}:${userId}`,
    }
  }
  const event = {
    Received: { category: 'request', type: 'RequestReceived', title: 'New medicine request' },
    Approved: { category: 'request', type: 'RequestApproved', title: 'Medicine request approved' },
    Rejected: { category: 'request', type: 'RequestRejected', title: 'Medicine request declined' },
    Cancelled: { category: 'request', type: 'RequestCancelled', title: 'Medicine request cancelled' },
  }[notification.event]
  if (!event) return null
  return {
    ...common, ...event, targetPath: `/requests?scope=${role}`,
    dedupeKey: `request:${request._id}:${notification._id}`,
  }
}

async function saveNotification(item, enabled) {
  if (!enabled[item.category]) return
  const { userId, dedupeKey, readAt, ...fields } = item
  try {
    await Notification.updateOne(
      { userId, dedupeKey },
      { $setOnInsert: {
        userId, dedupeKey, ...fields, createdAt: fields.createdAt || new Date(), readAt: readAt || null,
      } },
      { upsert: true }
    )
  } catch (error) {
    if (error.code !== 11000) throw error
  }
  if (readAt) {
    await Notification.updateOne({ userId, dedupeKey, readAt: null }, { $set: { readAt } })
  }
}

async function syncExpiryNotifications(userId) {
  const reminders = await ExpiryReminder.find({ userId }).sort({ createdAt: 1 }).lean()
  if (!reminders.length) return []
  const medicines = await Medicine.find({ _id: { $in: reminders.map((item) => item.medicineId) } })
    .select('name').lean()
  const names = new Map(medicines.map((item) => [String(item._id), item.name]))
  return reminders.flatMap((reminder) => {
    const name = names.get(String(reminder.medicineId))
    if (!name) return []
    return [sourceNotification(userId, {
      category: 'expiry', type: 'ExpiryReminder', title: 'Medicine expiry reminder',
      message: reminder.threshold === 0
        ? `${name} has reached its printed expiry date.`
        : `${name} expires in ${reminder.threshold} day(s).`,
      targetPath: `/medicines/${reminder.medicineId}`,
      dedupeKey: `expiry:${reminder._id}`, sourceType: 'ExpiryReminder',
      sourceId: String(reminder._id), createdAt: reminder.createdAt, readAt: reminder.readAt,
    })]
  })
}

async function syncRecallNotifications(userId) {
  const rows = await RecallNotification.find({ userId }).sort({ createdAt: 1 }).lean()
  return rows.map((item) => sourceNotification(userId, {
    category: 'recall', type: 'RecallAlert', title: 'Medicine recall alert',
    message: `${item.medicineName} (${item.match.toLowerCase()} match): ${item.severity} notice ${item.reference}.`,
    targetPath: `/recalls/${item.recallId}`,
    dedupeKey: `recall:${item._id}`, sourceType: 'RecallNotification',
    sourceId: String(item._id), createdAt: item.createdAt, readAt: item.readAt,
  }))
}

async function syncRequestNotifications(userId) {
  const requests = await MedicineRequest.find({ 'notifications.recipientId': userId })
    .select('listingId donorId requesterId medicine notifications').lean()
  const result = []
  for (const request of requests) {
    for (const notification of request.notifications || []) {
      if (String(notification.recipientId) !== String(userId)) continue
      const item = requestNotification(userId, request, notification)
      if (item) result.push(item)
    }
  }
  return result
}

async function syncOrganizationNotifications(userId) {
  const organizations = await Organization.find({ ownerId: userId })
    .select('name history').lean()
  const titles = {
    Verified: 'Organization verified',
    Rejected: 'Organization verification declined',
    Suspended: 'Organization account suspended',
    Reactivated: 'Organization account reactivated',
  }
  return organizations.flatMap((organization) => (organization.history || []).flatMap((event, index) => {
    const title = titles[event.action]
    if (!title) return []
    return [sourceNotification(userId, {
      category: 'organization', type: `Organization${event.action}`, title,
      message: `${organization.name}: ${event.reason || title}.`,
      targetPath: '/organization',
      dedupeKey: `organization:${organization._id}:${event.action}:${index}`,
      sourceType: 'Organization', sourceId: String(organization._id),
      createdAt: event.createdAt,
    })]
  }))
}

function historyRecipients(actorType, donorId, recipientId) {
  if (actorType === 'Recipient') return [String(donorId)]
  if (actorType === 'Donor') return [String(recipientId)]
  return [String(donorId), String(recipientId)]
}

function reservationHistoryNotification(userId, medicine, listing, reservation, event, index) {
  const donorId = String(medicine.userId)
  const recipientId = String(reservation.requesterId)
  const type = {
    Reserved: 'ReservationCreated',
    Cancelled: 'ReservationCancelled',
    Expired: 'ReservationExpired',
    Invalidated: 'ReservationInvalidated',
    Completed: 'ReservationCompleted',
  }[event.action]
  if (!type) return null
  return sourceNotification(userId, {
    category: 'reservation', type, title: `Reservation ${event.action.toLowerCase()}`,
    message: `${reservation.quantity} unit(s) of ${formatName(medicine)}: reservation ${event.action.toLowerCase()}.`,
    targetPath: `/reservations?scope=${userId === donorId ? 'incoming' : 'outgoing'}`,
    dedupeKey: `reservation:${medicine._id}:${listing._id}:${reservation._id}:${index}:${userId}`,
    sourceType: 'MedicineReservation', sourceId: String(reservation._id),
    sourceParentId: String(listing._id), createdAt: event.createdAt,
  })
}

function handoverHistoryNotification(userId, medicine, listing, reservation, handover, event, index) {
  const donorId = String(medicine.userId)
  const recipientId = String(reservation.requesterId)
  const titleMap = {
    Initiated: 'Donation handover started',
    QrRefreshed: 'Handover QR refreshed',
    Scanned: 'Handover QR scanned',
    DonorConfirmed: 'Donor confirmed handover',
    Completed: 'Donation handover completed',
    Expired: 'Donation handover expired',
    Invalidated: 'Donation handover invalidated',
  }
  const title = titleMap[event.action]
  if (!title) return null
  const dedupeKey = event.action === 'Completed'
    ? `handover-completed:${reservation.requestId}:${userId}`
    : `handover:${medicine._id}:${listing._id}:${reservation._id}:${handover._id}:${index}:${userId}`
  return sourceNotification(userId, {
    category: 'handover', type: `Handover${event.action}`,
    title, message: `${reservation.quantity} unit(s) of ${formatName(medicine)}. ${title}.`,
    targetPath: `/handovers`, dedupeKey, sourceType: 'MedicineHandover',
    sourceId: String(handover._id), sourceParentId: String(reservation._id),
    createdAt: event.createdAt,
  })
}

async function syncMedicineNotifications(userId) {
  const [owned, recipientRecords] = await Promise.all([
    Medicine.find({ userId }).select('userId name donationListings').lean(),
    Medicine.find({ 'donationListings.reservations.requesterId': userId })
      .select('userId name donationListings').lean(),
  ])
  const medicines = new Map([...owned, ...recipientRecords].map((item) => [String(item._id), item]))
  const result = []
  for (const medicine of medicines.values()) {
    const donorId = String(medicine.userId)
    for (const listing of medicine.donationListings || []) {
      if (donorId === String(userId)) {
        result.push(sourceNotification(userId, {
          category: 'donation', type: 'DonationPublished', title: 'Donation listing published',
          message: `${formatName(medicine)} was listed with ${listing.quantity} unit(s).`,
          targetPath: `/donations/${listing._id}`, dedupeKey: `donation:${listing._id}:published`,
          sourceType: 'DonationListing', sourceId: String(listing._id),
          createdAt: listing.createdAt || listing.updatedAt,
        }))
        if (listing.status === 'Cancelled' && listing.cancelledAt) {
          result.push(sourceNotification(userId, {
            category: 'donation', type: 'DonationCancelled', title: 'Donation listing cancelled',
            message: `Your listing for ${formatName(medicine)} was cancelled.`,
            targetPath: `/donations/${listing._id}`, dedupeKey: `donation:${listing._id}:cancelled`,
            sourceType: 'DonationListing', sourceId: String(listing._id), createdAt: listing.cancelledAt,
          }))
        }
      }
      for (const reservation of listing.reservations || []) {
        const recipientId = String(reservation.requesterId)
        if (recipientId !== String(userId) && donorId !== String(userId)) continue
        for (const [index, event] of (reservation.history || []).entries()) {
          if (event.action === 'Completed') continue
          if (!historyRecipients(event.actorType, donorId, recipientId).includes(String(userId))) continue
          const item = reservationHistoryNotification(userId, medicine, listing, reservation, event, index)
          if (item) result.push(item)
        }
        for (const handover of reservation.handovers || []) {
          for (const [index, event] of (handover.history || []).entries()) {
            if (!historyRecipients(event.actorType, donorId, recipientId).includes(String(userId))) continue
            const item = handoverHistoryNotification(userId, medicine, listing, reservation, handover, event, index)
            if (item) result.push(item)
          }
        }
      }
    }
  }
  return result
}

async function syncUserNotifications(userId, { maxAgeMs = 0 } = {}) {
  validateId(String(userId), 'user')
  let user
  let claimedAt
  if (maxAgeMs > 0) {
    claimedAt = new Date()
    const cutoff = new Date(claimedAt.getTime() - maxAgeMs)
    user = await User.findOneAndUpdate({
      _id: userId, status: 'active',
      $or: [{ notificationSyncAt: null }, { notificationSyncAt: { $lte: cutoff } }],
    }, { $set: { notificationSyncAt: claimedAt } }, { returnDocument: 'after' })
      .select('notificationPreferences status').lean()
    if (!user) {
      const current = await User.findById(userId).select('status').lean()
      if (!current || current.status !== 'active') {
        fail('An active account is required to view notifications.', 403)
      }
      return
    }
  } else {
    user = await User.findById(userId).select('notificationPreferences status').lean()
  }
  if (!user || user.status !== 'active') fail('An active account is required to view notifications.', 403)
  const preferences = Object.fromEntries(categories.map((category) => [
    category, user.notificationPreferences?.[category] !== false,
  ]))
  try {
    await Promise.all([monitorExpiry(userId), syncRecallNotificationsForUser(userId)])
    const items = [
      ...await syncExpiryNotifications(userId),
      ...await syncRecallNotifications(userId),
      ...await syncRequestNotifications(userId),
      ...await syncMedicineNotifications(userId),
      ...await syncOrganizationNotifications(userId),
    ]
    for (const item of items) await saveNotification(item, preferences)
  } catch (error) {
    if (claimedAt) {
      await User.updateOne({ _id: userId, notificationSyncAt: claimedAt }, { $set: { notificationSyncAt: null } })
    }
    throw error
  }
}

async function getNotifications(userId, filters = {}) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      Object.keys(filters).some((key) => !['category', 'read', 'page'].includes(key))) {
    fail('Unsupported notification filters.')
  }
  const page = parsePage(filters.page)
  if (filters.category && !categories.includes(filters.category)) fail('Invalid notification category.')
  if (filters.read && !['all', 'unread', 'read'].includes(filters.read)) fail('Invalid read filter.')
  await syncUserNotifications(userId)
  const query = { userId }
  if (filters.category) query.category = filters.category
  if (filters.read === 'unread') query.readAt = null
  if (filters.read === 'read') query.readAt = { $ne: null }
  const [records, total, unread] = await Promise.all([
    Notification.find(query).sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * pageSize).limit(pageSize).lean(),
    Notification.countDocuments(query),
    Notification.countDocuments({ userId, readAt: null }),
  ])
  return {
    page, pageSize, total, unread,
    notifications: records.map((item) => ({
      _id: String(item._id), category: item.category, type: item.type,
      title: item.title, message: item.message, targetPath: item.targetPath,
      readAt: item.readAt, createdAt: item.createdAt,
    })),
  }
}

async function getUnreadCount(userId) {
  await syncUserNotifications(userId, { maxAgeMs: 5 * 60 * 1000 })
  return { unread: await Notification.countDocuments({ userId, readAt: null }) }
}

function presentPreferences(user) {
  return {
    preferences: Object.fromEntries(categories.map((category) => [
      category, user.notificationPreferences?.[category] !== false,
    ])),
    emailAvailable: false,
  }
}

async function getNotificationPreferences(userId) {
  validateId(String(userId), 'user')
  const user = await User.findById(userId).select('notificationPreferences status').lean()
  if (!user || user.status !== 'active') fail('An active account is required to manage notification preferences.', 403)
  return presentPreferences(user)
}

async function updateNotificationPreferences(userId, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !categories.includes(key)) ||
      Object.values(data).some((value) => typeof value !== 'boolean')) {
    fail('Provide boolean values for supported in-app notification categories only.')
  }
  validateId(String(userId), 'user')
  const update = Object.fromEntries(Object.entries(data).map(([category, enabled]) => [
    `notificationPreferences.${category}`, enabled,
  ]))
  if (Object.keys(update).length) {
    const result = await User.updateOne({ _id: userId, status: 'active' }, { $set: update })
    if (!result.matchedCount) fail('An active account is required to manage notification preferences.', 403)
  }
  return getNotificationPreferences(userId)
}

async function syncReadState(notification, readAt) {
  if (notification.sourceType === 'ExpiryReminder') {
    await ExpiryReminder.updateOne({ _id: notification.sourceId, userId: notification.userId }, { $set: { readAt } })
  } else if (notification.sourceType === 'RecallNotification') {
    await RecallNotification.updateOne({ _id: notification.sourceId, userId: notification.userId }, { $set: { readAt } })
  } else if (notification.sourceType === 'MedicineRequest') {
    const sourceId = new mongoose.Types.ObjectId(notification.sourceId)
    const sourceParentId = new mongoose.Types.ObjectId(notification.sourceParentId)
    await MedicineRequest.updateOne({
      _id: sourceParentId,
      'notifications._id': sourceId,
      'notifications.recipientId': notification.userId,
    }, {
      $set: { 'notifications.$[item].readAt': readAt },
    }, {
      arrayFilters: [{ 'item._id': sourceId, 'item.recipientId': notification.userId }],
    })
  }
}

async function markNotificationRead(notificationId, userId) {
  validateId(notificationId)
  const existing = await Notification.findOne({ _id: notificationId, userId }).lean()
  if (!existing) fail('Notification not found.', 404)
  if (existing.readAt) return { read: true, readAt: existing.readAt }
  const readAt = new Date()
  await syncReadState(existing, readAt)
  await Notification.updateOne({ _id: notificationId, userId, readAt: null }, { $set: { readAt } })
  return { read: true, readAt }
}

async function markAllNotificationsRead(userId) {
  validateId(String(userId), 'user')
  const user = await User.findById(userId).select('status').lean()
  if (!user || user.status !== 'active') fail('An active account is required to manage notifications.', 403)
  const readAt = new Date()
  await Promise.all([
    ExpiryReminder.updateMany({ userId, readAt: null }, { $set: { readAt } }),
    RecallNotification.updateMany({ userId, readAt: null }, { $set: { readAt } }),
    MedicineRequest.updateMany({
      'notifications.recipientId': userId,
      'notifications.readAt': null,
    }, {
      $set: { 'notifications.$[item].readAt': readAt },
    }, {
      arrayFilters: [{ 'item.recipientId': userId, 'item.readAt': null }],
    }),
  ])
  await Notification.updateMany({ userId, readAt: null }, { $set: { readAt } })
  return { read: true, readAt }
}

module.exports = {
  categories, syncUserNotifications, getNotifications, getUnreadCount,
  getNotificationPreferences, updateNotificationPreferences,
  markNotificationRead, markAllNotificationsRead,
}
