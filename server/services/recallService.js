const mongoose = require('mongoose')
const Recall = require('../models/Recall')
const RecallNotification = require('../models/RecallNotification')
const Medicine = require('../models/Medicine')
const { requireSafetyAdmin } = require('./safetyService')
const { normalizeRecallValue, isUnknown, matchRecall, publicRecall } = require('../utils/recalls')
const { startOfDay } = require('../utils/expiry')
const backgroundJobMonitor = require('./backgroundJobMonitor')

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(id) {
  if (!mongoose.isObjectIdOrHexString(id)) fail('Invalid recall or notification ID.')
}

function validatePage(value = '1') {
  if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value)) fail('Invalid page.')
  return Number(value)
}

const fields = ['reference', 'matchBy', 'medicineName', 'manufacturer', 'strength', 'form', 'allBatches',
  'batchNumbers', 'severity', 'reason', 'sourceName', 'sourceUrl', 'noticeDate', 'status']

function validateRecall(data, editing) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => ![...fields, 'changeReason', ...(editing ? ['version'] : [])].includes(key))) {
    fail('Unsupported recall fields.')
  }
  const record = {}
  for (const field of ['reference', 'medicineName', 'manufacturer', 'reason', 'sourceName', 'sourceUrl', 'changeReason']) {
    const limit = ['reason', 'sourceUrl', 'changeReason'].includes(field) ? 2000 : 200
    if (typeof data[field] !== 'string' || isUnknown(data[field]) || data[field].trim().length > limit) {
      fail(`Provide valid ${field} text (at most ${limit} characters).`)
    }
    record[field] = data[field].trim()
  }
  for (const field of ['strength', 'form']) {
    if (data[field] !== undefined && (typeof data[field] !== 'string' || data[field].trim().length > 200)) {
      fail(`Invalid ${field}.`)
    }
    record[field] = (data[field] || '').trim()
  }
  if (record.strength && isUnknown(record.strength)) fail('Specify a strength from the notice or leave it unrestricted.')
  if (!['Brand', 'Generic'].includes(data.matchBy) ||
      !['Active', 'Resolved'].includes(data.status) ||
      !['Class I', 'Class II', 'Class III', 'Unclassified'].includes(data.severity) ||
      !['', 'Tablet', 'Capsule', 'Liquid', 'Injection', 'Topical', 'Other'].includes(record.form)) {
    fail('Invalid recall match type, status, severity, or form.')
  }
  if (!editing && data.status !== 'Active') fail('New recall notices must start active.')
  if (typeof data.allBatches !== 'boolean' || !Array.isArray(data.batchNumbers) || data.batchNumbers.length > 200 ||
      data.batchNumbers.some((batch) => typeof batch !== 'string' || isUnknown(batch) || batch.trim().length > 200)) {
    fail('Specify all batches or an explicit list of up to 200 valid batch numbers.')
  }
  const batchNumbers = [...new Map(data.batchNumbers.map((batch) => [normalizeRecallValue(batch), batch.trim()])).values()]
  if ((data.allBatches && batchNumbers.length) || (!data.allBatches && !batchNumbers.length)) {
    fail('Select either all batches with an empty list, or provide the affected batches.')
  }
  let url
  try { url = new URL(record.sourceUrl) } catch { fail('Provide a valid public HTTP(S) source URL.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    fail('Provide a valid public HTTP(S) source URL without credentials.')
  }
  if (typeof data.noticeDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.noticeDate) ||
      !Number.isFinite(new Date(data.noticeDate).getTime()) ||
      new Date(data.noticeDate).toISOString().slice(0, 10) !== data.noticeDate ||
      new Date(data.noticeDate) > startOfDay(new Date())) fail('Provide a valid notice date, not in the future.')
  if (editing && (!Number.isSafeInteger(data.version) || data.version < 0)) fail('A valid recall version is required.')
  return {
    ...record, matchBy: data.matchBy, status: data.status, severity: data.severity,
    allBatches: data.allBatches, batchNumbers, noticeDate: new Date(data.noticeDate),
  }
}

async function findRecall(id) {
  validateId(id)
  const recall = await Recall.findById(id).lean()
  if (!recall) fail('Recall not found.', 404)
  return recall
}

async function getRecalls(filters = {}) {
  if (Object.entries(filters).some(([key, value]) =>
    !['search', 'status', 'severity', 'page'].includes(key) || typeof value !== 'string')) fail('Invalid recall filter.')
  const page = validatePage(filters.page)
  const query = {}
  if (filters.status) {
    if (!['Active', 'Resolved'].includes(filters.status)) fail('Invalid recall status.')
    query.status = filters.status
  }
  if (filters.severity) {
    if (!['Class I', 'Class II', 'Class III', 'Unclassified'].includes(filters.severity)) fail('Invalid severity.')
    query.severity = filters.severity
  }
  if (filters.search) {
    if (filters.search.length > 200) fail('Search must be at most 200 characters.')
    const literal = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    query.$or = ['medicineName', 'manufacturer', 'reference', 'batchNumbers', 'sourceName'].map((field) => ({
      [field]: { $regex: literal, $options: 'i' },
    }))
  }
  const [recalls, total] = await Promise.all([
    Recall.find(query).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * 20).limit(20).select('-history').lean(),
    Recall.countDocuments(query),
  ])
  return { recalls: recalls.map(publicRecall), page, pageSize: 20, total }
}

async function getRecall(id) {
  return publicRecall(await findRecall(id))
}

async function saveRecall(userId, data, id) {
  await requireSafetyAdmin(userId)
  const validated = validateRecall(data, Boolean(id))
  const { changeReason, ...record } = validated
  const version = id ? data.version + 1 : 0
  const revision = { ...record, version, changedBy: userId, changedAt: new Date(), changeReason }
  const keys = { sourceKey: normalizeRecallValue(record.sourceName), referenceKey: normalizeRecallValue(record.reference) }
  let recall
  try {
    if (id) {
      validateId(id)
      recall = await Recall.findOneAndUpdate({ _id: id, __v: data.version }, {
        $set: { ...record, ...keys, notificationsPending: true },
        $push: { history: revision }, $inc: { __v: 1 },
      }, { returnDocument: 'after', runValidators: true }).lean()
      if (!recall) fail('Recall not found or changed. Refresh before editing.', 409)
    } else {
      recall = (await Recall.create({ ...record, ...keys, history: [revision] })).toObject()
    }
  } catch (error) {
    if (error.code === 11000) fail('This source/reference already has a recall record. Edit the existing notice.', 409)
    throw error
  }
  try {
    await syncRecallNotifications(recall)
  } catch (error) {
    console.error(`Recall ${recall._id} saved, but notification delivery failed: ${error.message}`)
    fail(`Recall ${recall._id} was saved and safety blocking is active as applicable, but notifications are pending. Refresh; background delivery will retry.`, 503)
  }
  return publicRecall({ ...recall, notificationsPending: false })
}

async function getRecallHistory(id, userId) {
  await requireSafetyAdmin(userId)
  return (await findRecall(id)).history.slice().reverse()
}

async function getAffectedMedicines(id, userId, pageValue) {
  await requireSafetyAdmin(userId)
  const recall = await findRecall(id)
  const page = validatePage(pageValue)
  const matches = []
  for await (const medicine of Medicine.find().select('name genericName manufacturer strength form batchNumber donationListings').cursor()) {
    const match = matchRecall(medicine, recall)
    if (match) matches.push({
      medicineId: String(medicine._id), medicineName: medicine.name, batchNumber: medicine.batchNumber, match,
      listings: medicine.donationListings.filter((listing) => listing.status === 'Active').map((listing) => ({
        _id: String(listing._id), quantity: listing.quantity,
        restriction: recall.status === 'Resolved' ? 'Other safety checks still apply' : match === 'Affected' ? 'Blocked' : 'ReviewRequired',
      })),
    })
  }
  return { medicines: matches.slice((page - 1) * 20, page * 20), total: matches.length, page, pageSize: 20 }
}

async function upsertNotification(key, details) {
  try {
    await RecallNotification.updateOne(key, { $setOnInsert: { ...key, ...details } }, { upsert: true })
  } catch (error) {
    if (error.code !== 11000) throw error
    console.info('Recall notification already delivered by another sync.')
  }
}

async function syncRecallNotifications(recall) {
  const recipients = new Map()
  const prior = await RecallNotification.find({ recallId: recall._id }).select('userId medicineId medicineName batchNumber').lean()
  for (const notification of prior) {
    recipients.set(`${notification.userId}:${notification.medicineId}`, {
      ...notification, match: recall.status === 'Resolved' ? 'Resolved' : 'Updated',
    })
  }
  for await (const medicine of Medicine.find().select('userId name genericName manufacturer strength form batchNumber').cursor()) {
    const currentMatch = recall.status === 'Active' ? matchRecall(medicine, recall) : null
    const previousMatch = recall.history?.some((revision) => matchRecall(medicine, revision))
    const match = currentMatch || (previousMatch ? (recall.status === 'Resolved' ? 'Resolved' : 'Updated') : null)
    if (match) recipients.set(`${medicine.userId}:${medicine._id}`, {
      userId: medicine.userId, medicineId: medicine._id, medicineName: medicine.name,
      batchNumber: medicine.batchNumber || '', match,
    })
  }
  for (const recipient of recipients.values()) {
    const key = { userId: recipient.userId, medicineId: recipient.medicineId, recallId: recall._id, revision: recall.__v }
    await upsertNotification(key, {
      medicineName: recipient.medicineName, batchNumber: recipient.batchNumber,
      match: recipient.match, severity: recall.severity, reference: recall.reference,
    })
  }
  await Recall.updateOne({ _id: recall._id, __v: recall.__v }, { $set: { notificationsPending: false } }, { timestamps: false })
}

async function syncUserNotifications(userId) {
  const [medicines, recalls] = await Promise.all([
    Medicine.find({ userId }).select('name genericName manufacturer strength form batchNumber').lean(),
    Recall.find({ status: 'Active' }).select('-history').lean(),
  ])
  for (const recall of recalls) {
    for (const medicine of medicines) {
      const match = matchRecall(medicine, recall)
      if (match) await upsertNotification({
        userId, medicineId: medicine._id, recallId: recall._id, revision: recall.__v,
      }, {
        medicineName: medicine.name, batchNumber: medicine.batchNumber || '',
        match, severity: recall.severity, reference: recall.reference,
      })
    }
  }
}

async function getRecallNotifications(userId, filters = {}) {
  if (Object.entries(filters).some(([key, value]) =>
    !['page', 'unread'].includes(key) || typeof value !== 'string')) fail('Invalid notification filter.')
  if (filters.unread && !['true', 'false'].includes(filters.unread)) fail('Invalid unread filter.')
  const page = validatePage(filters.page)
  await syncUserNotifications(userId)
  const scope = { userId, ...(filters.unread === 'true' ? { readAt: null } : {}) }
  const [notifications, total, unread] = await Promise.all([
    RecallNotification.find(scope).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 20).limit(20).select('-userId -__v').lean(),
    RecallNotification.countDocuments(scope), RecallNotification.countDocuments({ userId, readAt: null }),
  ])
  return { notifications, page, pageSize: 20, total, unread }
}

async function readRecallNotification(id, userId) {
  validateId(id)
  const result = await RecallNotification.findOneAndUpdate({ _id: id, userId, readAt: null },
    { $set: { readAt: new Date() } }, { returnDocument: 'after' }).select('-userId -__v').lean()
  if (result) return result
  const existing = await RecallNotification.findOne({ _id: id, userId }).select('-userId -__v').lean()
  if (!existing) fail('Notification not found.', 404)
  return existing
}

function startRecallMonitor() {
  const jobName = 'recall-notification-monitor'
  const intervalMs = 60000
  backgroundJobMonitor.registerJob(jobName, intervalMs)
  let activeRun
  const run = () => {
    if (activeRun) return activeRun
    activeRun = backgroundJobMonitor.runJob(jobName, async () => {
      const recalls = await Recall.find({ $or: [{ status: 'Active' }, { notificationsPending: true }] }).lean()
      for (const recall of recalls) await syncRecallNotifications(recall)
    }).catch((error) => console.error(`Recall notification monitoring failed: ${error.message}`))
      .finally(() => { activeRun = null })
    return activeRun
  }
  const timer = setInterval(run, 60000)
  timer.unref()
  run()
  return async () => {
    clearInterval(timer)
    if (activeRun) await activeRun
    backgroundJobMonitor.stopJob(jobName)
  }
}

module.exports = {
  getRecalls, getRecall, saveRecall, getRecallHistory, getAffectedMedicines,
  getRecallNotifications, readRecallNotification, syncRecallNotifications, syncUserNotifications, startRecallMonitor,
}
