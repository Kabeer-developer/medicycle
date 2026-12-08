const express = require('express')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const moderationService = require('../services/moderationService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/mine', async (req, res, next) => {
  try { res.json(await moderationService.listMyReports(req.userId, req.query)) } catch (error) { next(error) }
})
router.post('/', async (req, res, next) => {
  try { res.status(201).json(await moderationService.createReport(req.userId, req.body)) } catch (error) { next(error) }
})
router.get('/admin/reports', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await moderationService.listReports(req.userId, req.query)) } catch (error) { next(error) }
})
router.patch('/admin/reports/:id', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await moderationService.moderateReport(req.userId, req.params.id, req.body)) } catch (error) { next(error) }
})
router.get('/admin/events', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await moderationService.listTrustEvents(req.userId, req.query)) } catch (error) { next(error) }
})
router.get('/admin/users', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await moderationService.listUsersForModeration(req.userId, req.query)) } catch (error) { next(error) }
})
router.patch('/admin/users/:id', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await moderationService.moderateUser(req.userId, req.params.id, req.body)) } catch (error) { next(error) }
})

module.exports = router
