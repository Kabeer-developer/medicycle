const mongoose = require('mongoose')
const { createApp } = require('./app')
const { connectDatabase } = require('./config/database')
const { mongoUri, port } = require('./config/env')
const ExpiryReminder = require('./models/ExpiryReminder')
const { startExpiryMonitor } = require('./services/expiryService')
const Recall = require('./models/Recall')
const RecallNotification = require('./models/RecallNotification')
const { startRecallMonitor } = require('./services/recallService')
const MedicineRequest = require('./models/MedicineRequest')
const { startReservationMonitor } = require('./services/reservationService')

let stopExpiryMonitor
let stopRecallMonitor
let stopReservationMonitor
let shuttingDown = false

const app = createApp()
const server = app.listen(port, () => {
  console.log(`MediCycle API listening on http://localhost:${port}`)
})

if (!mongoUri) {
  console.error('MONGODB_URI is not configured; database-dependent features are unavailable.')
} else {
  connectDatabase(mongoUri)
    .then(async () => {
      console.log('MongoDB connected.')
      await Promise.all([ExpiryReminder.init(), Recall.init(), RecallNotification.init(), MedicineRequest.init()])
      if (!shuttingDown) {
        stopExpiryMonitor = startExpiryMonitor()
        stopRecallMonitor = startRecallMonitor()
        stopReservationMonitor = startReservationMonitor()
      }
    })
    .catch((error) => console.error(`Database/safety monitor startup failed: ${error.message}`))
}

function shutdown(signal) {
  shuttingDown = true
  console.log(`${signal} received; shutting down.`)
  server.close(async (error) => {
    if (error) {
      console.error(`HTTP server shutdown failed: ${error.message}`)
      process.exitCode = 1
    }

    try {
      if (stopExpiryMonitor) await stopExpiryMonitor()
      if (stopRecallMonitor) await stopRecallMonitor()
      if (stopReservationMonitor) await stopReservationMonitor()
      await mongoose.disconnect()
    } catch (disconnectError) {
      console.error(`MongoDB shutdown failed: ${disconnectError.message}`)
      process.exitCode = 1
    }
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

