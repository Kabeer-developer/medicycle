const cors = require('cors')
const express = require('express')
const { clientUrl, trustProxyHops } = require('./config/env')
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler')
const { requestLogger } = require('./middleware/requestLogger')
const { activeAccountMiddleware } = require('./middleware/authMiddleware')
const healthRoutes = require('./routes/healthRoutes')
const authRoutes = require('./routes/authRoutes')
const medicineRoutes = require('./routes/medicineRoutes')
const scannerRoutes = require('./routes/scannerRoutes')
const expiryRoutes = require('./routes/expiryRoutes')
const insightRoutes = require('./routes/insightRoutes')
const donationRoutes = require('./routes/donationRoutes')
const safetyRoutes = require('./routes/safetyRoutes')
const recallRoutes = require('./routes/recallRoutes')
const locationRoutes = require('./routes/locationRoutes')
const matchingRoutes = require('./routes/matchingRoutes')
const requestRoutes = require('./routes/requestRoutes')
const reservationRoutes = require('./routes/reservationRoutes')
const handoverRoutes = require('./routes/handoverRoutes')
const notificationRoutes = require('./routes/notificationRoutes')
const organizationRoutes = require('./routes/organizationRoutes')
const trustRoutes = require('./routes/trustRoutes')
const moderationRoutes = require('./routes/moderationRoutes')
const impactRoutes = require('./routes/impactRoutes')
const adminDashboardRoutes = require('./routes/adminDashboardRoutes')
const { loginRateLimit } = require('./middleware/loginRateLimit')

function createApp() {
  const app = express()

  app.set('trust proxy', trustProxyHops)
  app.use(requestLogger)
  app.use(cors({ origin: clientUrl }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/health', healthRoutes)
  app.use('/api/auth/login', loginRateLimit)
  app.use('/api/auth', authRoutes)
  app.use([
    '/api/medicines', '/api/scanner', '/api/expiry', '/api/insights',
    '/api/donations', '/api/safety', '/api/recalls', '/api/location',
    '/api/matches', '/api/requests', '/api/reservations', '/api/handovers',
    '/api/notifications', '/api/organizations', '/api/trust', '/api/moderation', '/api/impact',
  ], activeAccountMiddleware)
  app.use('/api/medicines', medicineRoutes)
  app.use('/api/scanner', scannerRoutes)
  app.use('/api/expiry', expiryRoutes)
  app.use('/api/insights', insightRoutes)
  app.use('/api/donations', donationRoutes)
  app.use('/api/safety', safetyRoutes)
  app.use('/api/recalls', recallRoutes)
  app.use('/api/location', locationRoutes)
  app.use('/api/matches', matchingRoutes)
  app.use('/api/requests', requestRoutes)
  app.use('/api/reservations', reservationRoutes)
  app.use('/api/handovers', handoverRoutes)
  app.use('/api/notifications', notificationRoutes)
  app.use('/api/organizations', organizationRoutes)
  app.use('/api/trust', trustRoutes)
  app.use('/api/moderation', moderationRoutes)
  app.use('/api/impact', impactRoutes)
  app.use('/api/admin', adminDashboardRoutes)
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

module.exports = { createApp }
