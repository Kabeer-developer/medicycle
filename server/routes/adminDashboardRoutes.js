const express = require('express')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const adminDashboardService = require('../services/adminDashboardService')

const router = express.Router()
router.use(authMiddleware, requireRole('ADMIN', 'SUPERADMIN'))
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/overview', async (req, res, next) => {
  try { res.json(await adminDashboardService.getOverview(req.userId)) } catch (error) { next(error) }
})

router.get('/audit', async (req, res, next) => {
  try { res.json(await adminDashboardService.listAuditLogs(req.userId, req.query)) } catch (error) { next(error) }
})

module.exports = router
