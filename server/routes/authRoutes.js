const express = require('express')
const { generateTokens, verifyToken } = require('../utils/jwtUtils')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const userService = require('../services/userService')

const router = express.Router()

router.post('/register', async (req, res, next) => {
  try {
    const { email, password, firstName, lastName } = req.body

    if (!email || !password) {
      const error = new Error('Email and password are required.')
      error.status = 400
      throw error
    }

    const user = await userService.createUser(email, password, firstName, lastName)
    const tokens = generateTokens(user._id.toString(), user.role)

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
    const { email, password } = req.body

    if (!email || !password) {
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

    const isPasswordValid = await userService.comparePassword(password, user.password)
    if (!isPasswordValid) {
      const error = new Error('Invalid email or password.')
      error.status = 401
      throw error
    }

    user.lastLogin = new Date()
    await user.save()

    const tokens = generateTokens(user._id.toString(), user.role)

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

router.post('/refresh', (req, res, next) => {
  try {
    const { refreshToken } = req.body

    if (!refreshToken) {
      const error = new Error('Refresh token is required.')
      error.status = 400
      throw error
    }

    const decoded = verifyToken(refreshToken)
    if (!decoded) {
      const error = new Error('Invalid or expired refresh token.')
      error.status = 401
      throw error
    }

    const tokens = generateTokens(decoded.userId, decoded.role || 'USER')
    res.json(tokens)
  } catch (error) {
    next(error)
  }
})

router.post('/logout', authMiddleware, (req, res) => {
  res.json({ message: 'Logged out successfully.' })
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
    const { firstName, lastName, phone } = req.body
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
    const { oldPassword, newPassword } = req.body

    if (!oldPassword || !newPassword) {
      const error = new Error('Old and new passwords are required.')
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
