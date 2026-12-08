const mongoose = require('mongoose')
const AbuseReport = require('../models/AbuseReport')
const Medicine = require('../models/Medicine')
const Organization = require('../models/Organization')
const Review = require('../models/Review')
const TrustEvent = require('../models/TrustEvent')
const User = require('../models/User')
const { revokeAllSessions } = require('./authSessionService')

const PAGE_SIZE = 20
const REPORT_WINDOW_MS = 24 * 60 * 60 * 1000
const categoriesByTarget = {
  User: ['Harassment', 'Fraud', 'InaccurateProfile', 'Privacy', 'Other'],
  Listing: ['Fraud', 'UnsafeListing', 'Privacy', 'Other'],
  Review: ['Harassment', 'Privacy', 'InappropriateReview', 'Other'],
}

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

function validateId(value, label) {
  if (!mongoose.isObjectIdOrHexString(value)) fail(`Invalid ${label} ID.`)
  return new mongoose.Types.ObjectId(value)
}

function parsePage(value = '1') {
  if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value)) fail('Invalid moderation page.')
  return Number(value)
}

function validateReason(reason, label = 'Reason') {
  if (typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 1000) {
    fail(`${label} must contain 10 to 1000 characters.`)
  }
  return reason.trim()
}

async function activeUser(userId) {
  const user = await User.findById(userId).select('status').lean()
  if (!user || (user.status && user.status !== 'active')) fail('An active account is required to submit a report.', 403)
}

async function requireAdmin(userId) {
  const user = await User.findById(userId).select('role status').lean()
  if (!user || (user.status && user.status !== 'active') || !['ADMIN', 'SUPERADMIN'].includes(user.role)) {
    fail('An active administrator account is required for moderation.', 403)
  }
  return user
}

async function reportSubject(targetType, targetId, reporterId) {
  if (targetType === 'User') {
    const user = await User.findById(targetId).select('_id').lean()
    if (!user) fail('Reported user not found.', 404)
    if (String(targetId) === String(reporterId)) fail('You cannot report your own account.')
    return user._id
  }

  if (targetType === 'Listing') {
    const medicine = await Medicine.findOne({ 'donationListings._id': targetId }).select('userId').lean()
    if (!medicine) fail('Reported donation listing not found.', 404)
    if (String(medicine.userId) === String(reporterId)) fail('You cannot report your own donation listing.')
    return medicine.userId
  }

  const review = await Review.findById(targetId).select('reviewerId status').lean()
  if (!review || review.status !== 'Published') fail('Published review not found.', 404)
  if (String(review.reviewerId) === String(reporterId)) fail('You cannot report your own review.')
  return review.reviewerId
}

async function emitTrustEvent(event) {
  try {
    await TrustEvent.updateOne({ dedupeKey: event.dedupeKey }, { $setOnInsert: event }, { upsert: true })
  } catch (error) {
    if (error.code !== 11000) throw error
  }
}

async function detectSuspiciousReporting(report, now) {
  const since = new Date(now.getTime() - REPORT_WINDOW_MS)
  const day = now.toISOString().slice(0, 10)
  const [reporterCount, distinctReporters] = await Promise.all([
    AbuseReport.countDocuments({ reporterId: report.reporterId, createdAt: { $gte: since } }),
    AbuseReport.distinct('reporterId', {
      targetType: report.targetType, targetId: report.targetId, createdAt: { $gte: since },
    }),
  ])
  const events = []
  if (reporterCount >= 5) {
    events.push({
      eventType: 'SuspiciousMassReporting',
      severity: 'Warning',
      actorId: report.reporterId,
      subjectUserId: report.reporterId,
      summary: 'An account submitted at least five unique reports in 24 hours; review for potential misuse.',
      dedupeKey: `mass-reporting:${report.reporterId}:${day}`,
    })
  }
  if (distinctReporters.length >= 3) {
    events.push({
      eventType: 'ReportVolumeSpike',
      severity: 'High',
      actorId: null,
      subjectUserId: report.subjectUserId,
      targetType: report.targetType,
      targetId: report.targetId,
      summary: 'At least three accounts reported the same target within 24 hours; investigate before taking action.',
      dedupeKey: `report-volume:${report.targetType}:${report.targetId}:${day}`,
    })
  }
  await Promise.all(events.map(emitTrustEvent))
}

async function createReport(reporterId, data) {
  await activeUser(reporterId)
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['targetType', 'targetId', 'category', 'description'].includes(key))) {
    fail('Unsupported report fields.')
  }
  if (!Object.hasOwn(categoriesByTarget, data.targetType)) fail('Choose a supported report target.')
  const targetId = validateId(data.targetId, 'target')
  if (!categoriesByTarget[data.targetType].includes(data.category)) fail('Choose a valid reason for this report type.')
  if (typeof data.description !== 'string' || data.description.trim().length < 20 || data.description.trim().length > 1000) {
    fail('Report details must contain 20 to 1000 characters.')
  }
  const subjectUserId = await reportSubject(data.targetType, targetId, reporterId)
  const now = new Date()
  let report
  try {
    report = await AbuseReport.create({
      reporterId,
      targetType: data.targetType,
      targetId,
      subjectUserId,
      activeKey: `${reporterId}:${data.targetType}:${targetId}`,
      category: data.category,
      description: data.description.trim(),
      history: [{ action: 'Submitted', actorId: reporterId, createdAt: now }],
    })
  } catch (error) {
    if (error.code === 11000) fail('You have already reported this target.', 409)
    throw error
  }

  await emitTrustEvent({
    eventType: 'ReportSubmitted',
    severity: 'Info',
    actorId: reporterId,
    subjectUserId,
    reportId: report._id,
    targetType: report.targetType,
    targetId: report.targetId,
    summary: 'A new abuse report was submitted for administrator review.',
    dedupeKey: `report-submitted:${report._id}`,
    createdAt: now,
  })
  await detectSuspiciousReporting(report, now)
  return {
    report: {
      _id: String(report._id),
      targetType: report.targetType,
      category: report.category,
      status: report.status,
      createdAt: report.createdAt,
    },
  }
}

async function listMyReports(reporterId, { page = '1' } = {}) {
  const pageNumber = parsePage(page)
  const query = { reporterId }
  const [reports, total] = await Promise.all([
    AbuseReport.find(query).sort({ createdAt: -1, _id: -1 })
      .skip((pageNumber - 1) * PAGE_SIZE).limit(PAGE_SIZE)
      .select('targetType category description status resolutionReason createdAt updatedAt').lean(),
    AbuseReport.countDocuments(query),
  ])
  return {
    page: pageNumber, pageSize: PAGE_SIZE, total,
    reports: reports.map((report) => ({
      _id: String(report._id), targetType: report.targetType, category: report.category,
      description: report.description, status: report.status, resolutionReason: report.resolutionReason,
      createdAt: report.createdAt, updatedAt: report.updatedAt,
    })),
  }
}

async function reportTargetSummary(report) {
  if (report.targetType === 'User') {
    const target = await User.findById(report.targetId).select('firstName lastName status').lean()
    return target ? {
      label: [target.firstName, target.lastName].filter(Boolean).join(' ') || 'MediCycle member',
      status: target.status,
    } : { label: 'User no longer available' }
  }
  if (report.targetType === 'Listing') {
    const medicine = await Medicine.findOne({ 'donationListings._id': report.targetId })
      .select('name donationListings._id donationListings.quantity donationListings.status').lean()
    const listing = medicine?.donationListings.find((item) => String(item._id) === String(report.targetId))
    return listing ? {
      label: medicine.name,
      status: listing.status,
      quantity: listing.quantity,
    } : { label: 'Listing no longer available' }
  }
  const review = await Review.findById(report.targetId).select('rating status revieweeType').lean()
  return review ? {
    label: `${review.rating}/5 ${review.revieweeType.toLowerCase()} review`,
    status: review.status,
  } : { label: 'Review no longer available' }
}

async function presentAdminReport(report) {
  const [reporter, subjectUser, target] = await Promise.all([
    User.findById(report.reporterId).select('firstName lastName').lean(),
    User.findById(report.subjectUserId).select('firstName lastName status role moderationStatus moderationReason __v').lean(),
    reportTargetSummary(report),
  ])
  return {
    _id: String(report._id),
    targetType: report.targetType,
    targetId: String(report.targetId),
    target,
    reporter: {
      _id: String(report.reporterId),
      displayName: [reporter?.firstName, reporter?.lastName].filter(Boolean).join(' ') || 'MediCycle member',
    },
    subjectUser: subjectUser ? {
      _id: String(subjectUser._id),
      displayName: [subjectUser.firstName, subjectUser.lastName].filter(Boolean).join(' ') || 'MediCycle member',
      status: subjectUser.status || 'active',
      role: subjectUser.role,
      moderationStatus: subjectUser.moderationStatus || 'Clear',
      moderationReason: subjectUser.moderationReason,
      version: subjectUser.__v,
    } : null,
    category: report.category,
    description: report.description,
    status: report.status,
    assignedTo: report.assignedTo ? String(report.assignedTo) : null,
    investigationNote: report.investigationNote,
    resolutionReason: report.resolutionReason,
    history: report.history.map((item) => ({
      action: item.action, actorId: String(item.actorId), reason: item.reason, createdAt: item.createdAt,
    })),
    version: report.__v,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt,
  }
}

async function listReports(adminId, { status = 'Open', page = '1' } = {}) {
  await requireAdmin(adminId)
  const pageNumber = parsePage(page)
  if (!['Open', 'InReview', 'Resolved', 'Dismissed'].includes(status)) fail('Invalid report status filter.')
  const query = { status }
  const [reports, total] = await Promise.all([
    AbuseReport.find(query).sort({ createdAt: -1, _id: -1 })
      .skip((pageNumber - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    AbuseReport.countDocuments(query),
  ])
  return {
    page: pageNumber, pageSize: PAGE_SIZE, total,
    reports: await Promise.all(reports.map(presentAdminReport)),
  }
}

async function moderateReport(adminId, reportId, data) {
  await requireAdmin(adminId)
  validateId(reportId, 'report')
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['action', 'reason', 'version'].includes(key))) {
    fail('Unsupported report moderation fields.')
  }
  if (!['Investigate', 'Resolve', 'Dismiss'].includes(data.action)) fail('Invalid report action.')
  const reason = validateReason(data.reason, 'Investigation or resolution reason')
  if (!Number.isSafeInteger(data.version) || data.version < 0) fail('A valid report version is required.')
  const report = await AbuseReport.findById(reportId)
  if (!report) fail('Report not found.', 404)
  if (report.__v !== data.version) fail('Report changed. Refresh the moderation queue.', 409)
  if (!['Open', 'InReview'].includes(report.status)) fail(`A ${report.status.toLowerCase()} report is closed.`, 409)
  const now = new Date()
  const eventByAction = {
    Investigate: ['Investigated', 'ReportInvestigated'],
    Resolve: ['Resolved', 'ReportResolved'],
    Dismiss: ['Dismissed', 'ReportDismissed'],
  }
  const [historyAction, eventType] = eventByAction[data.action]
  const actionDescription = {
    Investigate: 'investigated', Resolve: 'resolved', Dismiss: 'dismissed',
  }[data.action]
  report.status = { Investigate: 'InReview', Resolve: 'Resolved', Dismiss: 'Dismissed' }[data.action]
  if (data.action === 'Investigate') {
    report.assignedTo = adminId
    report.investigationNote = reason
  } else {
    report.resolutionReason = reason
    report.activeKey = null
  }
  report.history.push({ action: historyAction, actorId: adminId, reason, createdAt: now })
  try {
    await report.save()
  } catch (error) {
    if (error.name === 'VersionError') fail('Report changed while saving. Refresh the moderation queue.', 409)
    throw error
  }
  await emitTrustEvent({
    eventType,
    severity: 'Info',
    actorId: adminId,
    subjectUserId: report.subjectUserId,
    reportId: report._id,
    targetType: report.targetType,
    targetId: report.targetId,
    summary: `An administrator ${actionDescription} an abuse report.`,
    dedupeKey: `report-action:${report._id}:${report.__v}`,
    createdAt: now,
  })
  return { report: await presentAdminReport(report.toObject()) }
}

function presentModeratedUser(user) {
  const history = Array.isArray(user.moderationHistory) ? user.moderationHistory : []
  return {
    _id: String(user._id),
    displayName: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'MediCycle member',
    role: user.role,
    status: user.status || 'active',
    moderationStatus: user.moderationStatus || 'Clear',
    moderationReason: user.moderationReason,
    moderatedBy: user.moderatedBy ? String(user.moderatedBy) : null,
    moderationHistory: history.map((item) => ({
      action: item.action, actorId: String(item.actorId), reason: item.reason, createdAt: item.createdAt,
    })),
    version: user.__v,
  }
}

async function listUsersForModeration(adminId, { search = '', page = '1' } = {}) {
  await requireAdmin(adminId)
  const pageNumber = parsePage(page)
  if (typeof search !== 'string' || (search && (search.trim().length < 2 || search.trim().length > 120))) {
    fail('Account search must contain 2 to 120 characters.')
  }
  if (!search.trim()) return { page: pageNumber, pageSize: PAGE_SIZE, total: 0, users: [] }
  const value = search.trim()
  const query = mongoose.isObjectIdOrHexString(value)
    ? { _id: new mongoose.Types.ObjectId(value) }
    : { $or: ['firstName', 'lastName', 'email'].map((field) => ({
      [field]: { $regex: value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' },
    })) }
  const [users, total] = await Promise.all([
    User.find(query).sort({ _id: 1 }).skip((pageNumber - 1) * PAGE_SIZE).limit(PAGE_SIZE)
      .select('firstName lastName role status moderationStatus moderationReason moderatedBy moderationHistory __v').lean(),
    User.countDocuments(query),
  ])
  return {
    page: pageNumber, pageSize: PAGE_SIZE, total,
    users: users.map(presentModeratedUser),
  }
}

async function moderateUser(adminId, userId, data) {
  const admin = await requireAdmin(adminId)
  const targetId = validateId(userId, 'user')
  if (String(targetId) === String(adminId)) fail('Administrators cannot moderate their own account.', 403)
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['action', 'reason', 'version'].includes(key))) {
    fail('Unsupported user moderation fields.')
  }
  if (!['Flag', 'Unflag', 'Suspend', 'Reactivate', 'Deactivate'].includes(data.action)) {
    fail('Invalid user moderation action.')
  }
  const reason = validateReason(data.reason, 'Moderation reason')
  if (!Number.isSafeInteger(data.version) || data.version < 0) fail('A valid account version is required.')
  const user = await User.findById(targetId)
  if (!user) fail('User not found.', 404)
  if (user.__v !== data.version) fail('Account changed. Refresh the moderation queue.', 409)
  if (user.role !== 'USER' && admin.role !== 'SUPERADMIN') {
    fail('Only a super administrator can moderate administrator accounts.', 403)
  }
  const now = new Date()
  const events = {
    Flag: ['Flagged', 'UserFlagged'],
    Unflag: ['Unflagged', 'UserUnflagged'],
    Suspend: ['Suspended', 'AccountSuspended'],
    Reactivate: ['Reactivated', 'AccountReactivated'],
    Deactivate: ['Deactivated', 'AccountDeactivated'],
  }
  const [historyAction, eventType] = events[data.action]
  const actionDescription = {
    Flag: 'flagged', Unflag: 'unflagged', Suspend: 'suspended',
    Reactivate: 'reactivated', Deactivate: 'deactivated',
  }[data.action]
  if (data.action === 'Flag') {
    if (user.moderationStatus !== 'Clear' || user.status === 'deactivated') fail('This account cannot be flagged again.', 409)
    user.moderationStatus = 'Flagged'
  } else if (data.action === 'Unflag') {
    if (user.moderationStatus !== 'Flagged') fail('This account is not flagged.', 409)
    user.moderationStatus = 'Clear'
  } else if (data.action === 'Suspend') {
    if (user.status !== 'active') fail('Only an active account can be suspended.', 409)
    user.status = 'suspended'
  } else if (data.action === 'Reactivate') {
    if (user.status !== 'suspended') fail('Only a suspended account can be reactivated.', 409)
    user.status = 'active'
  } else {
    if (user.status === 'deactivated') fail('This account is already deactivated.', 409)
    user.status = 'deactivated'
  }
  user.moderationReason = reason
  user.moderatedBy = adminId
  user.moderationHistory.push({ action: historyAction, actorId: adminId, reason, createdAt: now })
  if (['Suspend', 'Deactivate'].includes(data.action)) await revokeAllSessions(user._id)
  try {
    await user.save()
  } catch (error) {
    if (error.name === 'VersionError') fail('Account changed while saving. Refresh the moderation queue.', 409)
    throw error
  }
  await emitTrustEvent({
    eventType,
    severity: data.action === 'Flag' ? 'Warning' : 'Info',
    actorId: adminId,
    subjectUserId: user._id,
    summary: `An administrator ${actionDescription} an account.`,
    dedupeKey: `user-moderation:${user._id}:${user.__v}`,
    createdAt: now,
  })
  return { user: presentModeratedUser(user) }
}

async function listTrustEvents(adminId, { severity = '', page = '1' } = {}) {
  await requireAdmin(adminId)
  const pageNumber = parsePage(page)
  if (severity && !['Info', 'Warning', 'High'].includes(severity)) fail('Invalid trust event severity.')
  const query = severity ? { severity } : {}
  const [events, total] = await Promise.all([
    TrustEvent.find(query).sort({ createdAt: -1, _id: -1 })
      .skip((pageNumber - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    TrustEvent.countDocuments(query),
  ])
  return {
    page: pageNumber, pageSize: PAGE_SIZE, total,
    events: events.map((event) => ({
      _id: String(event._id),
      eventType: event.eventType,
      severity: event.severity,
      actorId: event.actorId ? String(event.actorId) : null,
      subjectUserId: event.subjectUserId ? String(event.subjectUserId) : null,
      reportId: event.reportId ? String(event.reportId) : null,
      targetType: event.targetType,
      targetId: event.targetId ? String(event.targetId) : null,
      summary: event.summary,
      createdAt: event.createdAt,
    })),
  }
}

module.exports = {
  createReport, listMyReports, listReports, moderateReport,
  moderateUser, listUsersForModeration, listTrustEvents,
}
