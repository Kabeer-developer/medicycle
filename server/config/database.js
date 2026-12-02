const mongoose = require('mongoose')

async function connectDatabase(uri) {
  if (!uri) {
    throw new Error('MONGODB_URI is not configured.')
  }

  await mongoose.connect(uri)
  return mongoose.connection
}

function getDatabaseStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
}

module.exports = { connectDatabase, getDatabaseStatus }
