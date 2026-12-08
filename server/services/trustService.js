const mongoose = require('mongoose')
const Medicine = require('../models/Medicine')
const MedicineRequest = require('../models/MedicineRequest')
const Organization = require('../models/Organization')
const Review = require('../models/Review')
const User = require('../models/User')

const PAGE_SIZE = 20
const reviewTags = ['Communication', 'Punctuality', 'Respectful']
const DAY_MS = 24 * 60 * 60 * 1000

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
  if (typeof value !== 'string' || !/^[1-9]\d{0,5}$/.test(value)) fail('Invalid review page.')
  return Number(value)
}

async function activeReviewer(userId) {
  const user = await User.findById(userId).select('status').lean()
  if (!user || user.status !== 'active') fail('An active account is required to submit a review.', 403)
}

async function completedTransaction(handoverId) {
  const handoverObjectId = validateId(handoverId, 'handover')
  const medicine = await Medicine.findOne({
    'donationListings.reservations.handovers._id': handoverObjectId,
  }).select('userId donationListings._id donationListings.organizationId donationListings.reservations.requestId donationListings.reservations.requesterId donationListings.reservations.status donationListings.reservations.handovers').lean()
  if (!medicine) fail('Handover not found.', 404)

  for (const listing of medicine.donationListings || []) {
    for (const reservation of listing.reservations || []) {
      const handover = (reservation.handovers || []).find((item) => String(item._id) === String(handoverObjectId))
      if (!handover) continue
      if (handover.status !== 'Completed' || reservation.status !== 'Completed' || !handover.completedAt) {
        fail('Reviews are only available after a completed handover.', 409)
      }
      const request = await MedicineRequest.findOne({
        _id: reservation.requestId,
        medicineId: medicine._id,
        listingId: listing._id,
        donorId: medicine.userId,
        requesterId: reservation.requesterId,
        status: 'Completed',
      }).select('_id').lean()
      if (!request) fail('The completed handover could not be verified against its request.', 409)
      return { medicine, listing, reservation, handover }
    }
  }
  fail('Handover not found.', 404)
}

function reviewTarget(viewerId, transaction) {
  const donorId = String(transaction.medicine.userId)
  const recipientId = String(transaction.reservation.requesterId)
  if (String(viewerId) === donorId) {
    return { reviewerRole: 'Donor', revieweeType: 'User', revieweeId: transaction.reservation.requesterId }
  }
  if (String(viewerId) === recipientId) {
    return transaction.listing.organizationId
      ? { reviewerRole: 'Recipient', revieweeType: 'Organization', revieweeId: transaction.listing.organizationId }
      : { reviewerRole: 'Recipient', revieweeType: 'User', revieweeId: transaction.medicine.userId }
  }
  fail('Only a donor or recipient in this handover can submit a review.', 403)
}

function safeOwnReview(review) {
  return {
    _id: String(review._id),
    rating: review.rating,
    tags: review.tags,
    comment: review.comment,
    status: review.status,
    moderationReason: review.moderationReason,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  }
}

function safeModerationReview(review) {
  return {
    _id: String(review._id),
    handoverId: String(review.handoverId),
    reviewerId: String(review.reviewerId),
    reviewerRole: review.reviewerRole,
    revieweeType: review.revieweeType,
    revieweeId: String(review.revieweeId),
    rating: review.rating,
    tags: review.tags,
    comment: review.comment,
    status: review.status,
    moderationReason: review.moderationReason,
    history: (review.history || []).map((item) => ({
      action: item.action, actorId: String(item.actorId), reason: item.reason, createdAt: item.createdAt,
    })),
    version: review.__v,
    createdAt: review.createdAt,
  }
}

function validateReviewInput(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['handoverId', 'rating', 'tags', 'comment'].includes(key))) {
    fail('Unsupported review fields.')
  }
  if (!Number.isSafeInteger(data.rating) || data.rating < 1 || data.rating > 5) {
    fail('Rating must be a whole number from 1 to 5.')
  }
  if (data.tags !== undefined && (!Array.isArray(data.tags) || data.tags.length > 3 ||
      data.tags.some((tag) => !reviewTags.includes(tag)) || new Set(data.tags).size !== data.tags.length)) {
    fail('Choose up to three distinct supported review tags.')
  }
  if (data.comment !== undefined && (typeof data.comment !== 'string' || data.comment.trim().length > 500)) {
    fail('Review comment must be text of at most 500 characters.')
  }
  return {
    handoverId: validateId(data.handoverId, 'handover'),
    rating: data.rating,
    tags: data.tags || [],
    comment: (data.comment || '').trim(),
  }
}

async function reviewEligibility(viewerId, handoverId) {
  await activeReviewer(viewerId)
  const transaction = await completedTransaction(handoverId)
  const target = reviewTarget(viewerId, transaction)
  const existing = await Review.findOne({ handoverId, reviewerId: viewerId }).select('status').lean()
  return { eligible: !existing, reviewStatus: existing?.status || null, targetType: target.revieweeType }
}

async function submitReview(viewerId, data) {
  await activeReviewer(viewerId)
  const input = validateReviewInput(data)
  const transaction = await completedTransaction(input.handoverId)
  const target = reviewTarget(viewerId, transaction)
  try {
    const review = await Review.create({
      handoverId: input.handoverId,
      reviewerId: viewerId,
      ...target,
      rating: input.rating,
      tags: input.tags,
      comment: input.comment,
      history: [{ action: 'Submitted', actorId: viewerId }],
    })
    return { review: safeOwnReview(review) }
  } catch (error) {
    if (error.code === 11000) fail('You have already submitted a review for this handover.', 409)
    throw error
  }
}

async function listMyReviews(viewerId, { page = '1' } = {}) {
  const pageNumber = parsePage(page)
  const [reviews, total] = await Promise.all([
    Review.find({ reviewerId: viewerId }).sort({ createdAt: -1, _id: -1 })
      .skip((pageNumber - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    Review.countDocuments({ reviewerId: viewerId }),
  ])
  return { page: pageNumber, pageSize: PAGE_SIZE, total, reviews: reviews.map(safeOwnReview) }
}

async function requireTrustAdmin(userId) {
  const user = await User.findById(userId).select('role status').lean()
  if (!user || user.status !== 'active' || !['ADMIN', 'SUPERADMIN'].includes(user.role)) {
    fail('An active administrator account is required to moderate reviews.', 403)
  }
}

async function listReviewQueue(userId, { status = 'Pending', page = '1' } = {}) {
  await requireTrustAdmin(userId)
  const pageNumber = parsePage(page)
  if (!['Pending', 'Published', 'Rejected', 'Hidden'].includes(status)) fail('Invalid review status filter.')
  const query = { status }
  const [reviews, total] = await Promise.all([
    Review.find(query).sort({ createdAt: 1, _id: 1 })
      .skip((pageNumber - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    Review.countDocuments(query),
  ])
  return { page: pageNumber, pageSize: PAGE_SIZE, total, reviews: reviews.map(safeModerationReview) }
}

async function moderateReview(userId, reviewId, data) {
  await requireTrustAdmin(userId)
  validateId(reviewId, 'review')
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      Object.keys(data).some((key) => !['action', 'reason', 'version'].includes(key))) {
    fail('Unsupported review moderation fields.')
  }
  if (!['Publish', 'Reject', 'Hide', 'Restore'].includes(data.action)) fail('Invalid moderation action.')
  if (typeof data.reason !== 'string' || data.reason.trim().length < 10 || data.reason.trim().length > 1000) {
    fail('A moderation reason of 10 to 1000 characters is required.')
  }
  if (!Number.isSafeInteger(data.version) || data.version < 0) fail('A valid review version is required.')
  const review = await Review.findById(reviewId)
  if (!review) fail('Review not found.', 404)
  if (review.__v !== data.version) fail('Review changed. Refresh the moderation queue.', 409)
  const transitions = {
    Pending: { Publish: 'Published', Reject: 'Rejected' },
    Published: { Hide: 'Hidden' },
    Hidden: { Restore: 'Published' },
  }
  const nextStatus = transitions[review.status]?.[data.action]
  if (!nextStatus) fail(`A ${review.status.toLowerCase()} review cannot receive this moderation action.`, 409)
  const now = new Date()
  review.status = nextStatus
  review.moderationReason = data.reason.trim()
  review.moderatedBy = userId
  review.moderatedAt = now
  review.history.push({
    action: data.action === 'Publish' ? 'Published' : data.action === 'Reject' ? 'Rejected'
      : data.action === 'Hide' ? 'Hidden' : 'Restored',
    actorId: userId, reason: data.reason.trim(), createdAt: now,
  })
  await review.save()
  return { review: safeModerationReview(review) }
}

function collectHandovers(medicines, predicate = () => true) {
  const handovers = []
  for (const medicine of medicines) {
    for (const listing of medicine.donationListings || []) {
      if (!predicate(medicine, listing)) continue
      for (const reservation of listing.reservations || []) {
        for (const handover of reservation.handovers || []) handovers.push(handover)
      }
    }
  }
  return handovers
}

function donorResponseTimes(requests, userId) {
  return requests.flatMap((request) => {
    const submitted = request.history.find((item) => item.action === 'Submitted')?.createdAt || request.createdAt
    const response = request.history.find((item) =>
      ['Approved', 'Rejected'].includes(item.action) && String(item.actorId) === String(userId))
    if (!response) return []
    const elapsed = new Date(response.createdAt).getTime() - new Date(submitted).getTime()
    return Number.isFinite(elapsed) && elapsed >= 0 ? [elapsed] : []
  })
}

async function activityForUser(userId) {
  const medicines = await Medicine.find({
    $or: [{ userId }, { 'donationListings.reservations.requesterId': userId }],
  }).select('userId donationListings._id donationListings.reservations.requesterId donationListings.reservations.handovers').lean()
  let completedAsDonor = 0
  let completedAsRecipient = 0
  const handovers = []
  for (const medicine of medicines) {
    for (const listing of medicine.donationListings || []) {
      for (const reservation of listing.reservations || []) {
        const role = String(medicine.userId) === String(userId) ? 'Donor'
          : String(reservation.requesterId) === String(userId) ? 'Recipient' : null
        if (!role) continue
        for (const handover of reservation.handovers || []) {
          handovers.push(handover)
          if (handover.status === 'Completed') {
            if (role === 'Donor') completedAsDonor += 1
            else completedAsRecipient += 1
          }
        }
      }
    }
  }
  const requests = await MedicineRequest.find({ donorId: userId }).select('donorId createdAt history').lean()
  const responses = donorResponseTimes(requests, userId)
  return { handovers, completedAsDonor, completedAsRecipient, responses }
}

async function activityForOrganization(organization) {
  const medicines = await Medicine.find({ 'donationListings.organizationId': organization._id })
    .select('donationListings._id donationListings.organizationId donationListings.reservations.handovers').lean()
  const handovers = collectHandovers(medicines, (_medicine, listing) =>
    String(listing.organizationId) === String(organization._id))
  const listingIds = medicines.flatMap((medicine) => (medicine.donationListings || [])
    .filter((listing) => String(listing.organizationId) === String(organization._id))
    .map((listing) => listing._id))
  const requests = listingIds.length ? await MedicineRequest.find({
    donorId: organization.ownerId, listingId: { $in: listingIds },
  }).select('donorId createdAt history').lean() : []
  return {
    handovers,
    completedAsDonor: handovers.filter((item) => item.status === 'Completed').length,
    completedAsRecipient: 0,
    responses: donorResponseTimes(requests, organization.ownerId),
  }
}

function badgeCatalog({ activity, verifiedOrganization = false }) {
  const completed = activity.handovers.filter((item) => item.status === 'Completed')
  const responses = activity.responses || []
  const responsiveCount = responses.filter((elapsed) => elapsed <= DAY_MS).length
  const badges = [
    {
      id: 'verified-organization', label: 'Verified Organization', earned: verifiedOrganization,
      description: 'The organization has active, verified status on MediCycle.',
    },
    {
      id: 'experienced-donor', label: 'Experienced Donor', earned: activity.completedAsDonor >= 10,
      description: 'At least 10 completed donation handovers are recorded.',
    },
    {
      id: 'consistent-recipient', label: 'Consistent Recipient', earned: activity.completedAsRecipient >= 5,
      description: 'At least 5 completed recipient handovers are recorded.',
    },
    {
      id: 'perfect-completion', label: 'Perfect Completion',
      earned: activity.handovers.length >= 5 && activity.handovers.every((item) => item.status === 'Completed'),
      description: 'At least 5 handovers are recorded and every recorded attempt was completed.',
    },
    {
      id: 'highly-responsive', label: 'Highly Responsive',
      earned: responses.length >= 5 && responsiveCount / responses.length >= 0.8,
      description: 'At least 5 donor responses are recorded and at least 80% were within 24 hours.',
    },
    {
      id: 'safety-compliant', label: 'Safety Compliant',
      earned: completed.length >= 5 && completed.every((item) => Boolean(item.safetyPolicyVersionAtCompletion)),
      description: 'At least 5 completed donation handovers each passed the recorded platform safety gate at completion. This is not a medical or donor certification.',
    },
  ]
  return badges
}

async function publishedReviews(revieweeType, revieweeId) {
  const match = { revieweeType, revieweeId, status: 'Published' }
  const [summary, distribution, reviews] = await Promise.all([
    Review.aggregate([
      { $match: match },
      { $group: { _id: null, count: { $sum: 1 }, average: { $avg: '$rating' } } },
    ]),
    Review.aggregate([
      { $match: match },
      { $group: { _id: '$rating', count: { $sum: 1 } } },
    ]),
    Review.find(match).sort({ createdAt: -1, _id: -1 })
      .select('rating tags createdAt').limit(20).lean(),
  ])
  const counts = Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [rating, 0]))
  for (const item of distribution) counts[item._id] = item.count
  return {
    count: summary[0]?.count || 0,
    averageRating: summary[0] ? Math.round(summary[0].average * 10) / 10 : null,
    ratingDistribution: counts,
    reviews: reviews.map((review) => ({
      _id: String(review._id),
      rating: review.rating,
      tags: review.tags,
      reviewer: 'Verified transaction participant',
      createdAt: review.createdAt,
    })),
  }
}

async function userTrustProfile(userId, viewerId, { page = '1' } = {}) {
  const id = validateId(userId, 'user')
  const user = await User.findById(id).select('firstName lastName').lean()
  if (!user) fail('User trust profile not found.', 404)
  const activity = await activityForUser(id)
  const reviews = await publishedReviews('User', id)
  const badges = badgeCatalog({ activity })
  const ownReviews = String(id) === String(viewerId)
    ? await listMyReviews(viewerId, { page })
    : undefined
  return {
    profile: {
      type: 'User',
      displayName: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'MediCycle member',
      completedTransactions: activity.completedAsDonor + activity.completedAsRecipient,
      completedAsDonor: activity.completedAsDonor,
      completedAsRecipient: activity.completedAsRecipient,
      averageRating: reviews.averageRating,
      reviewCount: reviews.count,
      ratingDistribution: reviews.ratingDistribution,
      responseCount: activity.responses.length,
      responsesWithin24Hours: activity.responses.filter((elapsed) => elapsed <= DAY_MS).length,
      badges,
      reviews: reviews.reviews,
      ...(ownReviews ? { ownReviews } : {}),
      notice: 'Activity counts are based on recorded MediCycle handovers. Reviews are moderated, and reviewer identities and transaction details are not public.',
    },
  }
}

async function organizationTrustProfile(organizationId) {
  const id = validateId(organizationId, 'organization')
  const organization = await Organization.findById(id).select('name type status verificationStatus ownerId').lean()
  if (!organization) fail('Organization trust profile not found.', 404)
  const activity = await activityForOrganization(organization)
  const reviews = await publishedReviews('Organization', id)
  const badges = badgeCatalog({
    activity, verifiedOrganization: organization.status === 'Active' && organization.verificationStatus === 'Verified',
  })
  return {
    profile: {
      type: 'Organization',
      displayName: organization.name,
      organizationType: organization.type,
      status: organization.status,
      verificationStatus: organization.verificationStatus,
      completedTransactions: activity.completedAsDonor,
      averageRating: reviews.averageRating,
      reviewCount: reviews.count,
      ratingDistribution: reviews.ratingDistribution,
      badges,
      reviews: reviews.reviews,
      notice: 'Activity counts are based on recorded MediCycle handovers. Reviews are moderated, and reviewer identities and transaction details are not public.',
    },
  }
}

module.exports = {
  reviewEligibility, submitReview, listMyReviews,
  listReviewQueue, moderateReview, userTrustProfile, organizationTrustProfile,
}
