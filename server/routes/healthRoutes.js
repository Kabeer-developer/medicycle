const express = require('express')
const { getDatabaseStatus } = require('../config/database')

const router = express.Router()

router.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'medicycle-api',
    database: getDatabaseStatus(),
    timestamp: new Date().toISOString(),
  })
})

router.get('/ready', (req, res) => {
  const database = getDatabaseStatus()
  const ready = database === 'connected'

  res.status(ready ? 200 : 503).json({
    status: ready ? 'ok' : 'unavailable',
    service: 'medicycle-api',
    database,
    timestamp: new Date().toISOString(),
  })
})

module.exports = router
