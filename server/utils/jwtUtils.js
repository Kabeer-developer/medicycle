const jwt = require('jsonwebtoken')
const crypto = require('node:crypto')
const { nodeEnv } = require('../config/env')

const configuredSecret = process.env.JWT_SECRET?.trim()
if (nodeEnv === 'production' && (!configuredSecret || configuredSecret.length < 32)) {
  throw new Error('Production JWT_SECRET must be configured with at least 32 characters.')
}
const jwtSecret = configuredSecret || crypto.randomBytes(32)
const accessSecret = crypto.createHmac('sha256', jwtSecret).update('medicycle-access').digest()
const refreshSecret = crypto.createHmac('sha256', jwtSecret).update('medicycle-refresh').digest()
const issuer = 'medicycle-api'
const tokenAudience = { access: 'medicycle-client', refresh: 'medicycle-token-endpoint' }

function generateAccessToken(userId, role, sessionId) {
  return jwt.sign({
    userId, role, tokenType: 'access',
    ...(sessionId ? { sessionId: String(sessionId) } : {}),
  }, accessSecret, {
    algorithm: 'HS256', issuer, audience: tokenAudience.access, expiresIn: '15m',
  })
}

function generateRefreshToken(userId, sessionId) {
  return jwt.sign({
    userId, tokenType: 'refresh', tokenId: crypto.randomUUID(),
    ...(sessionId ? { sessionId: String(sessionId) } : {}),
  }, refreshSecret, {
    algorithm: 'HS256', issuer, audience: tokenAudience.refresh, expiresIn: '7d',
  })
}

function verifyToken(token, expectedType) {
  try {
    if (expectedType) {
      if (!Object.hasOwn(tokenAudience, expectedType)) return null
      const verified = jwt.verify(token, expectedType === 'access' ? accessSecret : refreshSecret, {
        algorithms: ['HS256'], issuer, audience: tokenAudience[expectedType],
      })
      return verified.tokenType === expectedType ? verified : null
    }
    return verifyToken(token, 'access') || verifyToken(token, 'refresh')
  } catch (error) {
    return null
  }
}

function generateTokens(userId, role, sessionId) {
  return {
    accessToken: generateAccessToken(userId, role, sessionId),
    refreshToken: generateRefreshToken(userId, sessionId),
  }
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  generateTokens,
  verifyToken,
}
