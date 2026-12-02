const jwt = require('jsonwebtoken')

const jwtSecret = process.env.JWT_SECRET || 'dev-secret-key'
const accessTokenExpiry = '15m'
const refreshTokenExpiry = '7d'

function generateAccessToken(userId, role) {
  return jwt.sign({ userId, role }, jwtSecret, {
    expiresIn: accessTokenExpiry,
  })
}

function generateRefreshToken(userId) {
  return jwt.sign({ userId }, jwtSecret, {
    expiresIn: refreshTokenExpiry,
  })
}

function verifyToken(token) {
  try {
    return jwt.verify(token, jwtSecret)
  } catch (error) {
    return null
  }
}

function generateTokens(userId, role) {
  return {
    accessToken: generateAccessToken(userId, role),
    refreshToken: generateRefreshToken(userId),
  }
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateTokens,
  verifyToken,
}
