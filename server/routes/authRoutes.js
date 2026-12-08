const express = require('express')
const mongoose = require('mongoose')
const { verifyToken } = require('../utils/jwtUtils')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const userService = require('../services/userService')
const authSessionService = require('../services/authSessionService')

const router = express.Router()

function requireBody(body, allowedFields) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowedFields.includes(key))) {
    const error = new Error('Invalid request fields.')
    error.status = 400
    throw error
  }
}

router.post('/register', async (req, res, next) => {
  try {
    requireBody(req.body, ['email', 'password', 'firstName', 'lastName'])
    const { email, password, firstName, lastName } = req.body

    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof password !== 'string' || password.length < 6 || password.length > 128 ||
        (firstName !== undefined && (typeof firstName !== 'string' || firstName.length > 100)) ||
        (lastName !== undefined && (typeof lastName !== 'string' || lastName.length > 100))) {
      const error = new Error('Provide valid registration details.')
      error.status = 400
      throw error
    }

    const user = await userService.createUser(email, password, firstName, lastName)
    const tokens = await authSessionService.createSession(user._id.toString(), user.role)

    res.status(201).json({
      user: {
        id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
      ...tokens,
    })
  } catch (error) {
    next(error)
  }
})

router.post('/login', async (req, res, next) => {
  try {
    requireBody(req.body, ['email', 'password'])
    const { email, password } = req.body

    if (typeof email !== 'string' || email.length > 254 ||
        typeof password !== 'string' || password.length < 1 || password.length > 128) {
      const error = new Error('Email and password are required.')
      error.status = 400
      throw error
    }

    const user = await userService.getUserByEmail(email)
    if (!user) {
      const error = new Error('Invalid email or password.')
      error.status = 401
      throw error
    }

    if (user.status !== 'active') {
      const error = new Error(`Account is ${user.status}.`)
      error.status = 403
      throw error
    }
    if (user.loginLockedUntil && user.loginLockedUntil.getTime() > Date.now()) {
      const error = new Error('Account temporarily locked after repeated failed sign-in attempts.')
      error.status = 429
      throw error
    }

    const isPasswordValid = await userService.comparePassword(password, user.password)
    if (!isPasswordValid) {
      await userService.recordFailedLogin(user._id)
      const error = new Error('Invalid email or password.')
      error.status = 401
      throw error
    }

    await userService.clearFailedLogins(user)
    user.lastLogin = new Date()
    await user.save()

    const tokens = await authSessionService.createSession(user._id.toString(), user.role)

    res.json({
      user: {
        id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
      ...tokens,
    })
  } catch (error) {
    next(error)
  }
})

router.post('/refresh', async (req, res, next) => {
  try {
    requireBody(req.body, ['refreshToken'])
    const { refreshToken } = req.body

    if (typeof refreshToken !== 'string' || refreshToken.length > 4096) {
      const error = new Error('Refresh token is required.')
      error.status = 400
      throw error
    }

    const decoded = verifyToken(refreshToken, 'refresh')
    if (!decoded) {
      const error = new Error('Invalid or expired refresh token.')
      error.status = 401
      throw error
    }

    if (!decoded.userId || !mongoose.isObjectIdOrHexString(decoded.userId)) {
      const error = new Error('Invalid or expired refresh token.')
      error.status = 401
      throw error
    }
    const user = await userService.getUserById(decoded.userId)
    if (!user || user.status !== 'active') {
      const error = new Error(user ? `Account is ${user.status}.` : 'Invalid or expired refresh token.')
      error.status = user ? 403 : 401
      throw error
    }
    if (!mongoose.isObjectIdOrHexString(decoded.sessionId)) {
      const error = new Error('Invalid or expired refresh token.')
      error.status = 401
      throw error
    }
    const tokens = await authSessionService.rotateRefreshToken(decoded, refreshToken, user.role)
    if (!tokens) {
      const error = new Error('Refresh token has expired or been revoked.')
      error.status = 401
      throw error
    }
    res.json(tokens)
  } catch (error) {
    next(error)
  }
})

router.post('/logout', async (req, res, next) => {
  try {
    requireBody(req.body, ['refreshToken'])
    if (typeof req.body.refreshToken !== 'string' || req.body.refreshToken.length > 4096 ||
        !await authSessionService.revokeRefreshToken(req.body.refreshToken)) {
      const error = new Error('Invalid or expired refresh token.')
      error.status = 401
      throw error
    }
    res.json({ message: 'Logged out successfully.' })
  } catch (error) { next(error) }
})

router.get('/profile', authMiddleware, async (req, res, next) => {
  try {
    const user = await userService.getUserById(req.user.userId)
    if (!user) {
      const error = new Error('User not found.')
      error.status = 404
      throw error
    }

    res.json({
      user: {
        id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        role: user.role,
        status: user.status,
        lastLogin: user.lastLogin,
      },
    })
  } catch (error) {
    next(error)
  }
})

router.put('/profile', authMiddleware, async (req, res, next) => {
  try {
    requireBody(req.body, ['firstName', 'lastName', 'phone'])
    const { firstName, lastName, phone } = req.body
    if (Object.values({ firstName, lastName, phone }).some((value) =>
      value !== undefined && (typeof value !== 'string' || value.length > 100))) {
      const error = new Error('Profile fields must be text of at most 100 characters.')
      error.status = 400
      throw error
    }
    const user = await userService.updateUserProfile(req.user.userId, {
      firstName,
      lastName,
      phone,
    })

    res.json({
      user: {
        id: user._id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        role: user.role,
      },
    })
  } catch (error) {
    next(error)
  }
})

router.post('/change-password', authMiddleware, async (req, res, next) => {
  try {
    requireBody(req.body, ['oldPassword', 'newPassword'])
    const { oldPassword, newPassword } = req.body

    if (typeof oldPassword !== 'string' || oldPassword.length < 1 || oldPassword.length > 128 ||
        typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      const error = new Error('Provide a valid current password and a new password of at least 6 characters.')
      error.status = 400
      throw error
    }

    await userService.changePassword(req.user.userId, oldPassword, newPassword)
    res.json({ message: 'Password changed successfully.' })
  } catch (error) {
    next(error)
  }
})

module.exports = router
