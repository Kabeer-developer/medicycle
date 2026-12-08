const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const impactService = require('../services/impactService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (Object.keys(req.query).length) {
    const error = new Error('Impact analytics do not accept query parameters.')
    error.status = 400
    return next(error)
  }
  next()
})

router.get('/me', async (req, res, next) => {
  try { res.json(await impactService.getPersonalImpact(req.userId)) } catch (error) { next(error) }
})
router.get('/organization', async (req, res, next) => {
  try { res.json(await impactService.getOrganizationImpact(req.userId)) } catch (error) { next(error) }
})
router.get('/platform', async (req, res, next) => {
  try { res.json(await impactService.getPlatformImpact(req.userId)) } catch (error) { next(error) }
})

module.exports = router
