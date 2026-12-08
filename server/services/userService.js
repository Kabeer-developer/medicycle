const bcryptjs = require('bcryptjs')
const User = require('../models/User')
const SecurityEvent = require('../models/SecurityEvent')
const { revokeAllSessions } = require('./authSessionService')

const LOGIN_LOCK_THRESHOLD = 5
const LOGIN_LOCK_DURATION_MS = 15 * 60 * 1000

async function hashPassword(password) {
  const salt = await bcryptjs.genSalt(10)
  return bcryptjs.hash(password, salt)
}

async function comparePassword(password, hashedPassword) {
  return bcryptjs.compare(password, hashedPassword)
}

async function createUser(email, password, firstName, lastName) {
  const existingUser = await User.findOne({ email: email.toLowerCase() })
  if (existingUser) {
    const error = new Error('Email already registered.')
    error.status = 400
    throw error
  }

  const hashedPassword = await hashPassword(password)
  const user = new User({
    email: email.toLowerCase(),
    password: hashedPassword,
    firstName: firstName || '',
    lastName: lastName || '',
  })

  return user.save()
}

async function getUserByEmail(email) {
  return User.findOne({ email: email.toLowerCase() })
    .select('+failedLoginAttempts +loginLockedUntil')
}

async function recordFailedLogin(userId, now = new Date()) {
  const attempts = { $add: [{ $ifNull: ['$failedLoginAttempts', 0] }, 1] }
  const lockedUntil = new Date(now.getTime() + LOGIN_LOCK_DURATION_MS)
  const user = await User.findByIdAndUpdate(userId, [
    {
      $set: {
        failedLoginAttempts: attempts,
        loginLockedUntil: { $cond: [{ $gte: [attempts, LOGIN_LOCK_THRESHOLD] }, lockedUntil, '$loginLockedUntil'] },
      },
    },
  ], { returnDocument: 'after', updatePipeline: true })
    .select('+failedLoginAttempts +loginLockedUntil').lean()
  if (user?.failedLoginAttempts === LOGIN_LOCK_THRESHOLD) {
    await SecurityEvent.create({
      eventType: 'AccountLocked',
      userId,
      summary: 'Account temporarily locked after repeated failed sign-in attempts.',
      createdAt: now,
    })
  }
  return user?.failedLoginAttempts || 0
}

async function clearFailedLogins(user) {
  user.failedLoginAttempts = 0
  user.loginLockedUntil = null
  await user.save()
}

async function getUserById(id) {
  return User.findById(id).select('-password')
}

async function updateUserProfile(userId, updates) {
  const allowedFields = ['firstName', 'lastName', 'phone']
  const filteredUpdates = {}

  allowedFields.forEach((field) => {
    if (field in updates) {
      filteredUpdates[field] = updates[field]
    }
  })

  const updatedUser = await User.findOneAndUpdate(
    { _id: userId, $or: [{ status: 'active' }, { status: { $exists: false } }] },
    filteredUpdates,
    { returnDocument: 'after' }
  ).select('-password')
  if (updatedUser) return updatedUser

  const user = await User.findById(userId).select('status')
  if (!user) {
    const error = new Error('User not found.')
    error.status = 404
    throw error
  }
  if (!user.status || user.status === 'active') {
    const error = new Error('User profile could not be updated.')
    error.status = 409
    throw error
  }
  const error = new Error(`Account is ${user.status}.`)
  error.status = 403
  throw error
}

async function changePassword(userId, oldPassword, newPassword) {
  const user = await User.findById(userId).select('+failedLoginAttempts +loginLockedUntil')
  if (!user) {
    const error = new Error('User not found.')
    error.status = 404
    throw error
  }
  if (user.status && user.status !== 'active') {
    const error = new Error(`Account is ${user.status}.`)
    error.status = 403
    throw error
  }

  const isPasswordValid = await comparePassword(oldPassword, user.password)
  if (!isPasswordValid) {
    const error = new Error('Current password is incorrect.')
    error.status = 400
    throw error
  }

  await revokeAllSessions(userId, null)
  user.password = await hashPassword(newPassword)
  await user.save()
  await SecurityEvent.create({
    eventType: 'PasswordChanged',
    userId,
    summary: 'Password changed and existing sessions invalidated.',
  })
  return user
}

module.exports = {
  comparePassword,
  clearFailedLogins,
  createUser,
  changePassword,
  getUserByEmail,
  getUserById,
  hashPassword,
  recordFailedLogin,
  updateUserProfile,
}
