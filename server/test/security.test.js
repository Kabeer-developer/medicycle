const assert = require('node:assert/strict')
const { after, afterEach, before, beforeEach, test } = require('node:test')
const mongoose = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server')
const { createApp } = require('../app')
const LoginSession = require('../models/LoginSession')
const SecurityEvent = require('../models/SecurityEvent')
const TrustEvent = require('../models/TrustEvent')
const User = require('../models/User')
const { resetLoginAttempts } = require('../middleware/loginRateLimit')
const { generateAccessToken, generateRefreshToken } = require('../utils/jwtUtils')
const authSessionService = require('../services/authSessionService')
const moderationService = require('../services/moderationService')

let database
let server
let baseUrl

before(async () => {
  database = await MongoMemoryServer.create()
  await mongoose.connect(database.getUri(), { dbName: 'medicycle-security-tests' })
  await Promise.all([LoginSession.init(), SecurityEvent.init(), TrustEvent.init(), User.init()])
  server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`
}, { timeout: 240000 })

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  await mongoose.disconnect()
  if (database) await database.stop()
})

beforeEach(async () => {
  resetLoginAttempts()
  await Promise.all([
    LoginSession.deleteMany({}), SecurityEvent.deleteMany({}), TrustEvent.deleteMany({}), User.deleteMany({}),
  ])
})

afterEach(() => resetLoginAttempts())

async function post(path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function login(email, password) {
  return post('/login', { email, password })
}

async function profile(accessToken) {
  return fetch(`${baseUrl}/profile`, { headers: { Authorization: `Bearer ${accessToken}` } })
}

test('refresh rotation detects replay and revokes sessions on logout and password change', async () => {
  const registeredResponse = await post('/register', {
    email: 'security@example.test', password: 'synthetic-password', firstName: 'Security',
  })
  assert.equal(registeredResponse.status, 201)
  const registered = await registeredResponse.json()
  assert.equal((await profile(registered.accessToken)).status, 200)

  const rotationResponse = await post('/refresh', { refreshToken: registered.refreshToken })
  assert.equal(rotationResponse.status, 200)
  const rotated = await rotationResponse.json()
  assert.notEqual(rotated.refreshToken, registered.refreshToken)
  assert.equal((await post('/refresh', { refreshToken: registered.refreshToken })).status, 401)
  assert.equal((await profile(rotated.accessToken)).status, 401)
  assert.equal(await LoginSession.countDocuments({ revokedAt: { $ne: null } }), 1)
  assert.equal(await SecurityEvent.countDocuments({ eventType: 'RefreshTokenReplay' }), 1)

  const firstLoginResponse = await login('security@example.test', 'synthetic-password')
  const firstLogin = await firstLoginResponse.json()
  const secondLoginResponse = await login('security@example.test', 'synthetic-password')
  const secondLogin = await secondLoginResponse.json()
  const changeResponse = await fetch(`${baseUrl}/change-password`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${firstLogin.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ oldPassword: 'synthetic-password', newPassword: 'new-synthetic-password' }),
  })
  assert.equal(changeResponse.status, 200)
  assert.equal((await profile(firstLogin.accessToken)).status, 401)
  assert.equal((await profile(secondLogin.accessToken)).status, 401)
  assert.equal(await LoginSession.countDocuments({ revokedAt: null }), 0)
  assert.equal(await SecurityEvent.countDocuments({ eventType: 'PasswordChanged' }), 1)

  const newLoginResponse = await login('security@example.test', 'new-synthetic-password')
  assert.equal(newLoginResponse.status, 200)
  const newLogin = await newLoginResponse.json()
  assert.equal((await post('/logout', { refreshToken: newLogin.refreshToken })).status, 200)
  assert.equal((await profile(newLogin.accessToken)).status, 401)
})

test('login rejects injection-shaped fields and locks accounts after repeated failures', async () => {
  await post('/register', { email: 'lockout@example.test', password: 'synthetic-password' })
  const injection = await post('/login', { email: { $ne: null }, password: 'synthetic-password' })
  assert.equal(injection.status, 400)
  const extraField = await post('/login', {
    email: 'lockout@example.test', password: 'synthetic-password', role: 'ADMIN',
  })
  assert.equal(extraField.status, 400)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal((await login('lockout@example.test', 'incorrect-password')).status, 401)
  }
  const locked = await login('lockout@example.test', 'synthetic-password')
  assert.equal(locked.status, 429)
  assert.equal(await SecurityEvent.countDocuments({ eventType: 'AccountLocked' }), 1)
})

test('login endpoint rate-limits repeated requests and refresh tokens cannot be used as access tokens', async () => {
  const account = await User.create({ email: 'rate-limit@example.test', password: 'synthetic-password' })
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.equal((await login('missing-account@example.test', 'incorrect-password')).status, 401)
  }
  const limited = await login('missing-account@example.test', 'incorrect-password')
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('retry-after')) > 0)

  const accessAsRefresh = await post('/refresh', {
    refreshToken: generateAccessToken(String(account._id), 'USER'),
  })
  assert.equal(accessAsRefresh.status, 401)
  const refreshAsAccess = await profile(generateRefreshToken(String(account._id)))
  assert.equal(refreshAsAccess.status, 401)
  const malformed = await profile('not-a-jwt')
  assert.equal(malformed.status, 401)
})

test('administrative suspension revokes every active login session', async () => {
  const admin = await User.create({
    email: 'session-admin@example.test', password: 'synthetic-password', role: 'ADMIN',
  })
  const account = await User.create({ email: 'session-target@example.test', password: 'synthetic-password' })
  const tokens = await authSessionService.createSession(String(account._id), account.role)
  const version = account.__v
  await moderationService.moderateUser(String(admin._id), String(account._id), {
    action: 'Suspend',
    reason: 'Suspension test requires active sessions to be revoked.',
    version,
  })
  assert.equal(await LoginSession.countDocuments({ userId: account._id, revokedAt: null }), 0)
  assert.equal((await profile(tokens.accessToken)).status, 401)
  assert.equal(await SecurityEvent.countDocuments({ eventType: 'SessionRevoked', userId: account._id }), 1)
})
