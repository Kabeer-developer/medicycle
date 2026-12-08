const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const {
  initiateHandover, refreshHandoverQr, scanHandoverQr,
  confirmHandover, receiveHandover, listHandovers,
} = require('../services/handoverService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

function invalidBody(message) {
  const error = new Error(message)
  error.status = 400
  throw error
}

function requireEmptyBody(body) {
  if (body && (typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length > 0)) {
    invalidBody('This handover action does not accept a request body.')
  }
}

router.get('/', async (req, res, next) => {
  try { res.json(await listHandovers(req.userId, req.query)) } catch (error) { next(error) }
})

router.post('/', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        Object.keys(req.body).some((key) => key !== 'reservationId')) {
      invalidBody('Provide only the active reservation ID.')
    }
    res.status(201).json(await initiateHandover(req.body.reservationId, req.userId))
  } catch (error) { next(error) }
})

router.post('/:id/qr', async (req, res, next) => {
  try {
    requireEmptyBody(req.body)
    res.json(await refreshHandoverQr(req.params.id, req.userId))
  } catch (error) { next(error) }
})

router.post('/:id/scan', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        Object.keys(req.body).some((key) => key !== 'token')) {
      invalidBody('Provide only the scanned QR token.')
    }
    res.json(await scanHandoverQr(req.params.id, req.body.token, req.userId))
  } catch (error) { next(error) }
})

router.post('/:id/confirm', async (req, res, next) => {
  try {
    requireEmptyBody(req.body)
    res.json(await confirmHandover(req.params.id, req.userId))
  } catch (error) { next(error) }
})

router.post('/:id/receive', async (req, res, next) => {
  try {
    requireEmptyBody(req.body)
    res.json(await receiveHandover(req.params.id, req.userId))
  } catch (error) { next(error) }
})

module.exports = router
