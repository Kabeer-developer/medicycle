const crypto = require('node:crypto')
const mongoose = require('mongoose')
const LoginSession = require('../models/LoginSession')
const SecurityEvent = require('../models/SecurityEvent')
const { generateTokens, verifyToken } = require('../utils/jwtUtils')

const REFRESH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

async function createSession(userId, role) {
  const sessionId = new mongoose.Types.ObjectId()
  const tokens = generateTokens(String(userId), role, sessionId)
  await LoginSession.create({
    _id: sessionId,
    userId,
    refreshTokenHash: hashToken(tokens.refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_SESSION_TTL_MS),
  })
  return tokens
}

async function rotateRefreshToken(decoded, refreshToken, role) {
  if (!decoded || !mongoose.isObjectIdOrHexString(decoded.userId) ||
      !mongoose.isObjectIdOrHexString(decoded.sessionId)) return null
  const now = new Date()
  const tokens = generateTokens(decoded.userId, role, decoded.sessionId)
  const rotated = await LoginSession.findOneAndUpdate({
    _id: decoded.sessionId,
    userId: decoded.userId,
    refreshTokenHash: hashToken(refreshToken),
    revokedAt: null,
    expiresAt: { $gt: now },
  }, {
    $set: {
      refreshTokenHash: hashToken(tokens.refreshToken),
      expiresAt: new Date(now.getTime() + REFRESH_SESSION_TTL_MS),
      lastUsedAt: now,
    },
  }, { returnDocument: 'after' }).select('+refreshTokenHash').lean()
  if (rotated) return tokens

  const session = await LoginSession.findOne({
    _id: decoded.sessionId, userId: decoded.userId, revokedAt: null, expiresAt: { $gt: now },
  })
  if (session) {
    session.revokedAt = now
    await session.save()
    await SecurityEvent.create({
      eventType: 'RefreshTokenReplay',
      userId: decoded.userId,
      summary: 'A previously rotated refresh token was reused; the session was revoked.',
      createdAt: now,
    })
  }
  return null
}

async function revokeRefreshToken(refreshToken) {
  const decoded = verifyToken(refreshToken, 'refresh')
  if (!decoded || !mongoose.isObjectIdOrHexString(decoded.userId) ||
      !mongoose.isObjectIdOrHexString(decoded.sessionId)) return false
  const now = new Date()
  const result = await LoginSession.updateOne({
    _id: decoded.sessionId,
    userId: decoded.userId,
    refreshTokenHash: hashToken(refreshToken),
    revokedAt: null,
    expiresAt: { $gt: now },
  }, { $set: { revokedAt: now } })
  if (!result.modifiedCount) return false
  await SecurityEvent.create({
    eventType: 'SessionRevoked',
    userId: decoded.userId,
    summary: 'An authenticated session was revoked.',
    createdAt: now,
  })
  return true
}

async function revokeSession(userId, sessionId, eventType = 'SessionRevoked') {
  if (!mongoose.isObjectIdOrHexString(sessionId)) return false
  const now = new Date()
  const result = await LoginSession.updateOne(
    { _id: sessionId, userId, revokedAt: null },
    { $set: { revokedAt: now } }
  )
  if (result.modifiedCount && eventType) {
    await SecurityEvent.create({
      eventType,
      userId,
      summary: eventType === 'PasswordChanged'
        ? 'All active sessions were revoked after a password change.'
        : 'An authenticated session was revoked.',
      createdAt: now,
    })
    return true
  }
  return false
}

async function revokeAllSessions(userId, eventType = 'SessionRevoked') {
  const now = new Date()
  const result = await LoginSession.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: now } }
  )
  if (result.modifiedCount && eventType) {
    await SecurityEvent.create({
      eventType,
      userId,
      summary: eventType === 'PasswordChanged'
        ? 'All active sessions were revoked after a password change.'
        : 'All active sessions were revoked after an account status change.',
      createdAt: now,
    })
  }
  return result.modifiedCount
}

module.exports = {
  createSession, rotateRefreshToken, revokeRefreshToken, revokeSession, revokeAllSessions,
}
