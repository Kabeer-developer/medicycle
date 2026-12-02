const bcryptjs = require('bcryptjs')
const User = require('../models/User')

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

  return User.findByIdAndUpdate(userId, filteredUpdates, { new: true }).select(
    '-password'
  )
}

async function changePassword(userId, oldPassword, newPassword) {
  const user = await User.findById(userId)
  if (!user) {
    const error = new Error('User not found.')
    error.status = 404
    throw error
  }

  const isPasswordValid = await comparePassword(oldPassword, user.password)
  if (!isPasswordValid) {
    const error = new Error('Current password is incorrect.')
    error.status = 400
    throw error
  }

  user.password = await hashPassword(newPassword)
  return user.save()
}

module.exports = {
  comparePassword,
  createUser,
  changePassword,
  getUserByEmail,
  getUserById,
  hashPassword,
  updateUserProfile,
}
