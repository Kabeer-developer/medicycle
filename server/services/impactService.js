const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const User = require('../models/User')
const { browseDonations } = require('./donationService')

const WASTE_KG_PER_UNIT = 0.02
const ESTIMATED_VALUE_INR_PER_UNIT = 25

function fail(message, status = 400) {
  const error = new Error(message)
  error.status = status
  throw error
}

async function activeAccount(userId) {
  const user = await User.findById(userId).select('status').lean()
  if (!user || user.status !== 'active') fail('An active account is required to view impact analytics.', 403)
}

function emptyPeriods(now) {
  const monthly = []
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))
    monthly.push({
      key: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
      label: date.toLocaleString('en', { month: 'short', timeZone: 'UTC' }),
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      completedDonations: 0,
      medicineUnits: 0,
    })
  }
  const yearly = []
  for (let year = now.getUTCFullYear() - 4; year <= now.getUTCFullYear(); year += 1) {
    yearly.push({ year, completedDonations: 0, medicineUnits: 0 })
  }
  return { monthly, yearly }
}

async function aggregateCompleted({ donorId, recipientId, organizationId } = {}, now = new Date()) {
  const medicineMatch = {}
  if (donorId) medicineMatch.userId = new mongoose.Types.ObjectId(donorId)
  if (organizationId) medicineMatch['donationListings.organizationId'] = new mongoose.Types.ObjectId(organizationId)
  if (recipientId) medicineMatch['donationListings.reservations.requesterId'] = new mongoose.Types.ObjectId(recipientId)

  const completedPath = 'donationListings.reservations.handovers'
  const completedAtPath = `${completedPath}.completedAt`
  const match = {
    [`${completedPath}.status`]: 'Completed',
    [completedAtPath]: { $type: 'date', $lte: now },
    ...(recipientId ? { 'donationListings.reservations.requesterId': new mongoose.Types.ObjectId(recipientId) } : {}),
    ...(organizationId ? { 'donationListings.organizationId': new mongoose.Types.ObjectId(organizationId) } : {}),
  }
  const periods = emptyPeriods(now)
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1))
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const yearStart = new Date(Date.UTC(now.getUTCFullYear() - 4, 0, 1))
  const nextYearStart = new Date(Date.UTC(now.getUTCFullYear() + 1, 0, 1))
  const [result] = await Medicine.aggregate([
    ...(Object.keys(medicineMatch).length ? [{ $match: medicineMatch }] : []),
    { $unwind: '$donationListings' },
    ...(organizationId ? [{ $match: { 'donationListings.organizationId': new mongoose.Types.ObjectId(organizationId) } }] : []),
    { $unwind: '$donationListings.reservations' },
    ...(recipientId ? [{ $match: { 'donationListings.reservations.requesterId': new mongoose.Types.ObjectId(recipientId) } }] : []),
    { $unwind: '$donationListings.reservations.handovers' },
    { $match: match },
    {
      $facet: {
        totals: [{
          $group: {
            _id: null,
            completedDonations: { $sum: 1 },
            medicineUnits: { $sum: '$donationListings.reservations.quantity' },
          },
        }],
        monthly: [
          { $match: { [completedAtPath]: { $gte: monthStart, $lt: nextMonthStart } } },
          {
            $group: {
              _id: {
                year: { $year: `$${completedAtPath}` },
                month: { $month: `$${completedAtPath}` },
              },
              completedDonations: { $sum: 1 },
              medicineUnits: { $sum: '$donationListings.reservations.quantity' },
            },
          },
        ],
        yearly: [
          { $match: { [completedAtPath]: { $gte: yearStart, $lt: nextYearStart } } },
          {
            $group: {
              _id: { $year: `$${completedAtPath}` },
              completedDonations: { $sum: 1 },
              medicineUnits: { $sum: '$donationListings.reservations.quantity' },
            },
          },
        ],
      },
    },
  ])
  const totals = result?.totals?.[0] || { completedDonations: 0, medicineUnits: 0 }
  const monthly = new Map((result?.monthly || []).map((item) => [
    `${item._id.year}-${String(item._id.month).padStart(2, '0')}`, item,
  ]))
  const yearly = new Map((result?.yearly || []).map((item) => [item._id, item]))
  return {
    factual: {
      completedDonations: totals.completedDonations,
      medicineUnits: totals.medicineUnits,
    },
    monthlyTrends: periods.monthly.map((period) => {
      const current = monthly.get(period.key)
      return current ? {
        ...period,
        completedDonations: current.completedDonations,
        medicineUnits: current.medicineUnits,
      } : period
    }),
    yearlyTrends: periods.yearly.map((period) => {
      const current = yearly.get(period.year)
      return current ? {
        ...period,
        completedDonations: current.completedDonations,
        medicineUnits: current.medicineUnits,
      } : period
    }),
  }
}

async function currentSupplyDemand(userId, scope) {
  const isPersonal = scope.type === 'personal'
  const listings = await browseDonations(userId, isPersonal ? { mine: 'true' } : {})
  const scopedListings = listings.filter((listing) =>
    listing.status === 'Active' && listing.availableQuantity > 0 &&
    (!scope.organizationId || listing.organization?._id === String(scope.organizationId))
  )
  const requestQuery = scope.type === 'personal'
    ? { requesterId: userId, status: 'Pending' }
    : scope.organizationId
      ? {
        listingId: {
          $in: (await Medicine.find({ 'donationListings.organizationId': scope.organizationId })
            .select('donationListings._id donationListings.organizationId').lean())
            .flatMap((medicine) => medicine.donationListings
              .filter((listing) => String(listing.organizationId) === String(scope.organizationId))
              .map((listing) => listing._id)),
        },
        status: 'Pending',
      }
      : { status: 'Pending' }
  const pendingRequests = await MedicineRequest.find(requestQuery).select('quantity').lean()
  return {
    availableListedUnits: scopedListings.reduce((total, listing) => total + listing.availableQuantity, 0),
    activeListings: scopedListings.length,
    pendingRequests: pendingRequests.length,
    requestedUnits: pendingRequests.reduce((total, request) => total + request.quantity, 0),
  }
}

function estimates(medicineUnits) {
  return {
    estimatedWasteDivertedKg: Number((medicineUnits * WASTE_KG_PER_UNIT).toFixed(2)),
    estimatedEconomicValueInr: Number((medicineUnits * ESTIMATED_VALUE_INR_PER_UNIT).toFixed(2)),
    methodology: {
      environmentalFactorKgPerUnit: WASTE_KG_PER_UNIT,
      environmentalDescription: 'Illustrative proxy of 20 g of medicine/product waste per completed unit; this is not a measured weight or emissions estimate.',
      economicFactorInrPerUnit: ESTIMATED_VALUE_INR_PER_UNIT,
      economicDescription: 'Illustrative proxy of ₹25 per completed unit; this is not market pricing or patient savings.',
    },
  }
}

async function getPersonalImpact(userId) {
  await activeAccount(userId)
  const [donated, received, supplyDemand] = await Promise.all([
    aggregateCompleted({ donorId: userId }),
    aggregateCompleted({ recipientId: userId }),
    currentSupplyDemand(userId, { type: 'personal' }),
  ])
  return {
    scope: 'personal',
    factual: donated.factual,
    received: received.factual,
    monthlyTrends: donated.monthlyTrends,
    yearlyTrends: donated.yearlyTrends,
    supplyDemand,
    estimates: estimates(donated.factual.medicineUnits),
  }
}

async function getOrganizationImpact(userId) {
  await activeAccount(userId)
  const organization = await Organization.findOne({ ownerId: userId })
    .select('_id name').lean()
  if (!organization) fail('Organization analytics are only available to an organization owner.', 403)
  const scope = { type: 'organization', organizationId: organization._id }
  const [completed, supplyDemand] = await Promise.all([
    aggregateCompleted(scope),
    currentSupplyDemand(userId, scope),
  ])
  return {
    scope: 'organization',
    organization: { name: organization.name },
    factual: completed.factual,
    monthlyTrends: completed.monthlyTrends,
    yearlyTrends: completed.yearlyTrends,
    supplyDemand,
    estimates: estimates(completed.factual.medicineUnits),
  }
}

async function getPlatformImpact(userId) {
  await activeAccount(userId)
  const [completed, supplyDemand] = await Promise.all([
    aggregateCompleted(),
    currentSupplyDemand(userId, { type: 'platform' }),
  ])
  return {
    scope: 'platform',
    factual: completed.factual,
    monthlyTrends: completed.monthlyTrends,
    yearlyTrends: completed.yearlyTrends,
    supplyDemand,
    estimates: estimates(completed.factual.medicineUnits),
  }
}

module.exports = { getPersonalImpact, getOrganizationImpact, getPlatformImpact }
