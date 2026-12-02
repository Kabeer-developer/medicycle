const cors = require('cors')
const express = require('express')
const { clientUrl } = require('./config/env')
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler')
const healthRoutes = require('./routes/healthRoutes')
const authRoutes = require('./routes/authRoutes')
const medicineRoutes = require('./routes/medicineRoutes')

function createApp() {
  const app = express()

  app.use(cors({ origin: clientUrl }))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api/health', healthRoutes)
  app.use('/api/auth', authRoutes)
  app.use('/api/medicines', medicineRoutes)
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}

module.exports = { createApp }
