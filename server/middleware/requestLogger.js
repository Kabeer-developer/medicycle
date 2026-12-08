const crypto = require('node:crypto')
const { nodeEnv } = require('../config/env')

function requestLogger(req, res, next) {
  const startedAt = process.hrtime.bigint()
  const route = `/${req.path.split('/').filter(Boolean).slice(0, 2).join('/')}`
  req.requestId = crypto.randomUUID()
  res.setHeader('X-Request-ID', req.requestId)

  res.once('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
    if (nodeEnv !== 'production' && res.statusCode < 400 && durationMs < 1000) return

    console.info(JSON.stringify({
      level: res.statusCode >= 500 ? 'error' : 'info',
      event: 'http_request',
      requestId: req.requestId,
      method: req.method,
      route,
      status: res.statusCode,
      durationMs: Math.round(durationMs),
    }))
  })

  next()
}

module.exports = { requestLogger }
