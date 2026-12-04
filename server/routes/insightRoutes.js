const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const { getInventoryInsights } = require('../services/insightService')

const router = express.Router()
router.use(authMiddleware)

router.get('/', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store')
    res.json(await getInventoryInsights(req.userId))
  } catch (error) {
    next(error)
  }
})

router.post('/generate', async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store')
    res.json(await getInventoryInsights(req.userId, { useAI: true }))
  } catch (error) {
    next(error)
  }
})

module.exports = router
