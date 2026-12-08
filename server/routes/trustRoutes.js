const express = require('express')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const trustService = require('../services/trustService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/users/:id', async (req, res, next) => {
  try { res.json(await trustService.userTrustProfile(req.params.id, req.userId, req.query)) } catch (error) { next(error) }
})
router.get('/organizations/:id', async (req, res, next) => {
  try { res.json(await trustService.organizationTrustProfile(req.params.id)) } catch (error) { next(error) }
})
router.get('/reviews/eligibility/:handoverId', async (req, res, next) => {
  try { res.json(await trustService.reviewEligibility(req.userId, req.params.handoverId)) } catch (error) { next(error) }
})
router.get('/reviews/mine', async (req, res, next) => {
  try { res.json(await trustService.listMyReviews(req.userId, req.query)) } catch (error) { next(error) }
})
router.post('/reviews', async (req, res, next) => {
  try { res.status(201).json(await trustService.submitReview(req.userId, req.body)) } catch (error) { next(error) }
})
router.get('/admin/reviews', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await trustService.listReviewQueue(req.userId, req.query)) } catch (error) { next(error) }
})
router.patch('/admin/reviews/:id', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await trustService.moderateReview(req.userId, req.params.id, req.body)) } catch (error) { next(error) }
})

module.exports = router
