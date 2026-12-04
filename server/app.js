const cors = require('cors')
const express = require('express')
const { clientUrl } = require('./config/env')
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler')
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

function createApp() {
  const app = express()

  app.use(cors({ origin: clientUrl }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/health', healthRoutes)
  app.use('/api/auth', authRoutes)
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
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

module.exports = { createApp }
