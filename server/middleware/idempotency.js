const crypto = require('node:crypto')
const IdempotencyRecord = require('../models/IdempotencyRecord')

const RECORD_LIFETIME_MS = 24 * 60 * 60 * 1000
const PROCESSING_LIFETIME_MS = 5 * 60 * 1000
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/

function requestHash(req) {
  return crypto.createHash('sha256')
    .update(JSON.stringify({ method: req.method, path: req.originalUrl, body: req.body }))
    .digest('hex')
}

function idempotencyMiddleware(req, res, next) {
  const key = req.get('Idempotency-Key')
  if (!key) return next()

  if (!KEY_PATTERN.test(key)) {
    const error = new Error('Idempotency-Key must be 8 to 128 URL-safe characters.')
    error.status = 400
    return next(error)
  }

  const hash = requestHash(req)
  let record

  IdempotencyRecord.create({
    userId: req.userId,
    key,
    requestHash: hash,
    expiresAt: new Date(Date.now() + PROCESSING_LIFETIME_MS),
  }).then((created) => {
    record = created
    const sendJson = res.json.bind(res)
    res.json = (body) => {
      const status = res.statusCode
      if (status >= 500) {
        IdempotencyRecord.deleteOne({ _id: record._id }).then(() => sendJson(body)).catch((error) => {
          console.error('Failed to release failed idempotency record.', error)
          sendJson(body)
        })
        return res
      }
      IdempotencyRecord.updateOne(
        { _id: record._id, state: 'processing' },
        {
          $set: {
            state: 'completed',
            responseStatus: status,
            responseBody: body,
            expiresAt: new Date(Date.now() + RECORD_LIFETIME_MS),
          },
        },
      ).then(() => sendJson(body)).catch((error) => {
        console.error('Failed to persist idempotent response.', error)
        sendJson(body)
      })
      return res
    }
    next()
  }).catch(async (error) => {
    if (error.code !== 11000) return next(error)

    try {
      const existing = await IdempotencyRecord.findOne({ userId: req.userId, key }).lean()
      if (!existing) return next(error)
      if (existing.requestHash !== hash) {
        const conflict = new Error('This idempotency key was already used for a different request.')
        conflict.status = 409
        return next(conflict)
      }
      if (existing.state === 'completed') {
        res.set('Idempotency-Replayed', 'true')
        res.set('Cache-Control', 'no-store')
        return res.status(existing.responseStatus).json(existing.responseBody)
      }

      res.set('Retry-After', '1')
      const pending = new Error('An identical request is still being processed. Retry shortly.')
      pending.status = 409
      return next(pending)
    } catch (lookupError) {
      return next(lookupError)
    }
  })
}

module.exports = { idempotencyMiddleware }
