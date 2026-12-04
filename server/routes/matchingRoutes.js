const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const { findMatches, interpretMatchQuery } = require('../services/matchingService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.post('/search', async (req, res, next) => {
  try { res.json(await findMatches(req.userId, req.body)) } catch (error) { next(error) }
})
router.post('/interpret', async (req, res, next) => {
  try { res.json(await interpretMatchQuery(req.userId, req.body)) } catch (error) { next(error) }
})

module.exports = router
