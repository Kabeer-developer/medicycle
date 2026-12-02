const { verifyToken } = require('../utils/jwtUtils')

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const error = new Error('Missing or invalid authorization header.')
    error.status = 401
    return next(error)
  }

  const token = authHeader.slice(7)
  const decoded = verifyToken(token)

  if (!decoded) {
    const error = new Error('Invalid or expired token.')
    error.status = 401
    return next(error)
  }

  req.user = decoded
  req.userId = decoded.userId
  next()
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

module.exports = { authMiddleware, requireRole }
