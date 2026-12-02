const mongoose = require('mongoose')
const { createApp } = require('./app')
const { connectDatabase } = require('./config/database')
const { mongoUri, port } = require('./config/env')

const app = createApp()
const server = app.listen(port, () => {
  console.log(`MediCycle API listening on http://localhost:${port}`)
})

if (!mongoUri) {
  console.error('MONGODB_URI is not configured; database-dependent features are unavailable.')
} else {
  connectDatabase(mongoUri)
    .then(() => console.log('MongoDB connected.'))
    .catch((error) => console.error(`MongoDB connection failed: ${error.message}`))
}

function shutdown(signal) {
  console.log(`${signal} received; shutting down.`)
  server.close(async (error) => {
    if (error) {
      console.error(`HTTP server shutdown failed: ${error.message}`)
      process.exitCode = 1
    }

    try {
      await mongoose.disconnect()
    } catch (disconnectError) {
      console.error(`MongoDB shutdown failed: ${disconnectError.message}`)
      process.exitCode = 1
    }
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

