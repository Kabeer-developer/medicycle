const express = require('express')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const { getReviewQueue, reviewMedicine } = require('../services/safetyService')

const router = express.Router()
router.use(authMiddleware, requireRole('ADMIN', 'SUPERADMIN'))
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.get('/reviews', async (req, res, next) => {
  try {
    res.json(await getReviewQueue(req.userId, req.query.page))
  } catch (error) {
    next(error)
  }
})
router.put('/reviews/:id', async (req, res, next) => {
  try {
    res.json(await reviewMedicine(req.params.id, req.userId, req.body))
  } catch (error) {
    next(error)
  }
})

module.exports = router
