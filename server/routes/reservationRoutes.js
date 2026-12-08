const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const { idempotencyMiddleware } = require('../middleware/idempotency')
const {
  listReservations, reserveApprovedRequest, cancelReservation,
} = require('../services/reservationService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.use((req, res, next) => {
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) return next()
  return idempotencyMiddleware(req, res, next)
})
router.get('/', async (req, res, next) => {
  try { res.json(await listReservations(req.userId, req.query)) } catch (error) { next(error) }
})
router.post('/', async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) ||
        Object.keys(req.body).some((key) => key !== 'requestId')) {
      const error = new Error('Provide only the approved request ID.')
      error.status = 400
      throw error
    }
    res.status(201).json(await reserveApprovedRequest(req.body.requestId, req.userId))
  } catch (error) { next(error) }
})
router.patch('/:id/cancel', async (req, res, next) => {
  try { res.json(await cancelReservation(req.params.id, req.userId)) } catch (error) { next(error) }
})

module.exports = router
