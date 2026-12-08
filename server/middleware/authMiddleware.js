const { verifyToken } = require('../utils/jwtUtils')
const mongoose = require('mongoose')
const User = require('../models/User')
const LoginSession = require('../models/LoginSession')

async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      const error = new Error('Missing or invalid authorization header.')
      error.status = 401
      return next(error)
    }

    const decoded = verifyToken(authHeader.slice(7), 'access')
    if (!decoded || !mongoose.isObjectIdOrHexString(decoded.userId)) {
      const error = new Error('Invalid or expired token.')
      error.status = 401
      return next(error)
    }
    if (decoded.sessionId) {
      const session = await LoginSession.exists({
        _id: decoded.sessionId,
        userId: decoded.userId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
      if (!session) {
        const error = new Error('Session has expired or been revoked.')
        error.status = 401
        return next(error)
      }
    }

    req.user = { ...decoded, role: req.accountRole || decoded.role }
    req.userId = decoded.userId
    next()
  } catch (error) {
    next(error)
  }
}

async function activeAccountMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization
    if (!authHeader || !authHeader.startsWith('Bearer ')) return next()
    const decoded = verifyToken(authHeader.slice(7))
    if (!decoded || !mongoose.isObjectIdOrHexString(decoded.userId)) return next()
    const account = await User.findById(decoded.userId).select('role status').lean()
    if (!account) {
      const error = new Error('Invalid or expired token.')
      error.status = 401
      return next(error)
    }
    req.accountRole = account.role
    const locationSharingRevocation = req.baseUrl === '/api/location' &&
      ((req.method === 'DELETE' && req.path === '/') ||
        (req.method === 'PATCH' && req.path === '/sharing' && req.body?.sharingEnabled === false))
    if (account.status && account.status !== 'active' && !locationSharingRevocation) {
      const error = new Error(`Account is ${account.status}.`)
      error.status = 403
      return next(error)
    }
    next()
  } catch (error) {
    next(error)
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      const error = new Error('Authentication required.')
      error.status = 401
      return next(error)
    }

    if (!allowedRoles.includes(req.user.role)) {
      const error = new Error('Insufficient permissions.')
      error.status = 403
      return next(error)
    }

    next()
  }
}

module.exports = { authMiddleware, activeAccountMiddleware, requireRole }
