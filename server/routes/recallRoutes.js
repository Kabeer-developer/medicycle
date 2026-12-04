const express = require('express')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const {
  getRecalls, getRecall, saveRecall, getRecallHistory, getAffectedMedicines,
  getRecallNotifications, readRecallNotification,
} = require('../services/recallService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.get('/notifications', async (req, res, next) => {
  try { res.json(await getRecallNotifications(req.userId, req.query)) } catch (error) { next(error) }
})
router.patch('/notifications/:id/read', async (req, res, next) => {
  try { res.json(await readRecallNotification(req.params.id, req.userId)) } catch (error) { next(error) }
})
router.get('/', async (req, res, next) => {
  try { res.json(await getRecalls(req.query)) } catch (error) { next(error) }
})
router.post('/', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.status(201).json(await saveRecall(req.userId, req.body)) } catch (error) { next(error) }
})
router.get('/:id/history', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await getRecallHistory(req.params.id, req.userId)) } catch (error) { next(error) }
})
router.get('/:id/affected', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await getAffectedMedicines(req.params.id, req.userId, req.query.page)) } catch (error) { next(error) }
})
router.get('/:id', async (req, res, next) => {
  try { res.json(await getRecall(req.params.id)) } catch (error) { next(error) }
})
router.put('/:id', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await saveRecall(req.userId, req.body, req.params.id)) } catch (error) { next(error) }
})

module.exports = router
