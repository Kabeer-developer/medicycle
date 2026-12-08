const mongoose = require('mongoose')
const AbuseReport = require('../models/AbuseReport')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const Recall = require('../models/Recall')
const Review = require('../models/Review')
const SecurityEvent = require('../models/SecurityEvent')
const TrustEvent = require('../models/TrustEvent')
const User = require('../models/User')
const { getDatabaseStatus } = require('../config/database')
const { getBackgroundJobStatus } = require('./backgroundJobMonitor')
const { browseDonations } = require('./donationService')

const PAGE_SIZE = 25
const auditCollections = [
  { collection: Organization.collection.name, field: 'history', entityType: 'Organization' },
  { collection: AbuseReport.collection.name, field: 'history', entityType: 'AbuseReport' },
  { collection: Review.collection.name, field: 'history', entityType: 'Review' },
  { collection: Recall.collection.name, field: 'history', entityType: 'Recall', reasonField: 'changeReason' },
  { collection: User.collection.name, field: 'moderationHistory', entityType: 'Account' },
]

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

async function requireAdmin(userId) {
  if (!mongoose.isObjectIdOrHexString(userId)) fail('An active administrator account is required.', 403)
  const user = await User.findById(userId).select('role status').lean()
  if (!user || user.status !== 'active' || !['ADMIN', 'SUPERADMIN'].includes(user.role)) {
    fail('An active administrator account is required.', 403)
  }
}

async function getOverview(userId) {
  await requireAdmin(userId)
  const now = new Date()
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const expiryLimit = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000)
  const [
    usersTotal, activeUsers, suspendedUsers, deactivatedUsers,
    inventory, requestStatuses, organizationStatuses, recallStatuses,
    reportStatuses, reviewStatuses, trustEvents, securityEvents, completedTransfers, listings,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ status: 'active' }),
    User.countDocuments({ status: 'suspended' }),
    User.countDocuments({ status: 'deactivated' }),
    Medicine.aggregate([
      {
        $group: {
          _id: null,
          medicines: { $sum: 1 },
          units: { $sum: '$quantity' },
          expired: { $sum: { $cond: [{ $lt: ['$expiryDate', today] }, 1, 0] } },
          expiringWithin30Days: {
            $sum: { $cond: [{ $and: [{ $gte: ['$expiryDate', today] }, { $lte: ['$expiryDate', expiryLimit] }] }, 1, 0] },
          },
        },
      },
    ]),
    MedicineRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Organization.aggregate([{ $group: { _id: { verificationStatus: '$verificationStatus', status: '$status' }, count: { $sum: 1 } } }]),
    Recall.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    AbuseReport.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Review.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    TrustEvent.countDocuments({}),
    SecurityEvent.countDocuments({}),
    Medicine.aggregate([
      { $unwind: '$donationListings' },
      { $unwind: '$donationListings.reservations' },
      { $unwind: '$donationListings.reservations.handovers' },
      { $match: { 'donationListings.reservations.handovers.status': 'Completed' } },
      { $group: { _id: null, donations: { $sum: 1 }, units: { $sum: '$donationListings.reservations.quantity' } } },
    ]),
    browseDonations(userId),
  ])
  const countBy = (rows) => Object.fromEntries(rows.map((row) => [row._id, row.count]))
  const orgByStatus = {}
  for (const row of organizationStatuses) {
    orgByStatus[`${row._id.verificationStatus}:${row._id.status}`] = row.count
  }
  const inventoryTotals = inventory[0] || { medicines: 0, units: 0, expired: 0, expiringWithin30Days: 0 }
  const completed = completedTransfers[0] || { donations: 0, units: 0 }
  return {
    generatedAt: now,
    platform: {
      users: { total: usersTotal, active: activeUsers, suspended: suspendedUsers, deactivated: deactivatedUsers },
      organizations: {
        total: organizationStatuses.reduce((sum, item) => sum + item.count, 0),
        pendingVerification: orgByStatus['Pending:Active'] || 0,
        verified: orgByStatus['Verified:Active'] || 0,
        suspended: Object.entries(orgByStatus).filter(([key]) => key.endsWith(':Suspended'))
          .reduce((sum, [, count]) => sum + count, 0),
      },
      inventory: inventoryTotals,
      donations: {
        completed: completed.donations,
        completedUnits: completed.units,
        activeListings: listings.length,
        availableListedUnits: listings.reduce((sum, listing) => sum + listing.availableQuantity, 0),
      },
      requests: countBy(requestStatuses),
      recalls: countBy(recallStatuses),
      abuseReports: countBy(reportStatuses),
      reviews: countBy(reviewStatuses),
      trustEvents,
      securityEvents,
    },
    system: {
      database: getDatabaseStatus(),
      backgroundJobs: getBackgroundJobStatus(),
      uptimeSeconds: Math.floor(process.uptime()),
      checkedAt: now,
    },
  }
}

function parseAuditFilters(filters) {
  const allowed = ['page', 'entityType', 'actorId', 'action', 'from', 'to', 'search']
  if (!filters || typeof filters !== 'object' || Array.isArray(filters) ||
      Object.keys(filters).some((key) => !allowed.includes(key))) fail('Unsupported audit filters.')
  const pageValue = filters.page || '1'
  if (typeof pageValue !== 'string' || !/^[1-9]\d{0,5}$/.test(pageValue)) fail('Invalid audit page.')
  if (filters.actorId && !mongoose.isObjectIdOrHexString(filters.actorId)) fail('Invalid audit actor ID.')
  const dateFilter = {}
  for (const key of ['from', 'to']) {
    if (filters[key] === undefined) continue
    const date = new Date(filters[key])
    if (typeof filters[key] !== 'string' || !Number.isFinite(date.getTime())) fail(`Invalid audit ${key} date.`)
    dateFilter[key === 'from' ? '$gte' : '$lte'] = date
  }
  if (dateFilter.$gte && dateFilter.$lte && dateFilter.$gte > dateFilter.$lte) fail('Audit date range is reversed.')
  if (typeof filters.search !== 'undefined' && typeof filters.search !== 'string') {
    fail('Audit search must be text.')
  }
  const search = filters.search === undefined ? '' : filters.search.trim()
  if (search.length > 100) {
    fail('Audit search must be at most 100 characters.')
  }
  if (filters.entityType && !['Account', 'Organization', 'AbuseReport', 'Review', 'Recall', 'SafetyReview', 'TrustEvent'].includes(filters.entityType)) {
    fail('Invalid audit entity type.')
  }
  if (filters.action !== undefined && (typeof filters.action !== 'string' || filters.action.trim().length > 100)) {
    fail('Audit action must be at most 100 characters.')
  }
  return {
    page: Number(pageValue),
    entityType: filters.entityType,
    actorId: filters.actorId ? new mongoose.Types.ObjectId(filters.actorId) : undefined,
    action: filters.action?.trim() || undefined,
    dateFilter,
    search,
  }
}

function historyProjection(field, entityType, reasonField = 'reason') {
  return [
    {
      $project: {
        entries: {
          $map: {
            input: { $ifNull: [`$${field}`, []] },
            as: 'event',
            in: {
              entityType: { $literal: entityType },
              entityId: { $toString: '$_id' },
              action: '$$event.action',
              actorId: { $toString: '$$event.actorId' },
              reason: { $ifNull: [`$$event.${reasonField}`, ''] },
              createdAt: '$$event.createdAt',
            },
          },
        },
      },
    },
    { $unwind: '$entries' },
    { $replaceRoot: { newRoot: '$entries' } },
  ]
}

function auditPipeline(filters) {
  const pipeline = historyProjection('moderationHistory', 'Account')
  for (const source of auditCollections.slice(0, -1)) {
    pipeline.push({ $unionWith: { coll: source.collection, pipeline: historyProjection(source.field, source.entityType, source.reasonField) } })
  }
  pipeline.push({
    $unionWith: {
      coll: TrustEvent.collection.name,
      pipeline: [
        {
          $project: {
            entityType: { $literal: 'TrustEvent' },
            entityId: { $toString: '$_id' },
            action: '$eventType',
            actorId: { $cond: ['$actorId', { $toString: '$actorId' }, null] },
            reason: '$summary',
            createdAt: 1,
          },
        },
      ],
    },
  })
  pipeline.push({
    $unionWith: {
      coll: SecurityEvent.collection.name,
      pipeline: [
        {
          $project: {
            entityType: { $literal: 'SecurityEvent' },
            entityId: { $toString: '$_id' },
            action: '$eventType',
            actorId: { $cond: ['$userId', { $toString: '$userId' }, null] },
            reason: '$summary',
            createdAt: 1,
          },
        },
      ],
    },
  })
  pipeline.push({
    $unionWith: {
      coll: Medicine.collection.name,
      pipeline: [
        { $match: { 'safetyReview.reviewedAt': { $type: 'date' } } },
        {
          $project: {
            entityType: { $literal: 'SafetyReview' },
            entityId: { $toString: '$_id' },
            action: { $literal: 'SafetyReviewed' },
            actorId: { $toString: '$safetyReview.reviewedBy' },
            reason: { $literal: 'Donation safety verification recorded.' },
            createdAt: '$safetyReview.reviewedAt',
          },
        },
      ],
    },
  })
  const match = {}
  if (filters.entityType) match.entityType = filters.entityType
  if (filters.actorId) match.actorId = String(filters.actorId)
  if (filters.action) match.action = filters.action
  if (Object.keys(filters.dateFilter).length) match.createdAt = filters.dateFilter
  if (filters.search) {
    const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    match.$or = [
      { action: { $regex: escaped, $options: 'i' } },
      { reason: { $regex: escaped, $options: 'i' } },
      { entityId: { $regex: escaped, $options: 'i' } },
      { actorId: { $regex: escaped, $options: 'i' } },
    ]
  }
  pipeline.push(
    { $match: match },
    { $sort: { createdAt: -1, entityId: 1 } },
    {
      $facet: {
        entries: [{ $skip: (filters.page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE }],
        total: [{ $count: 'count' }],
      },
    },
  )
  return pipeline
}

async function listAuditLogs(userId, query) {
  await requireAdmin(userId)
  const filters = parseAuditFilters(query)
  const [result] = await User.aggregate(auditPipeline(filters))
  const entries = result?.entries || []
  return {
    page: filters.page,
    pageSize: PAGE_SIZE,
    total: result?.total?.[0]?.count || 0,
    entries: entries.map((entry) => ({
      ...entry,
      _id: `${entry.entityType}:${entry.entityId}:${new Date(entry.createdAt).toISOString()}:${entry.action}`,
    })),
  }
}

module.exports = { getOverview, listAuditLogs }
