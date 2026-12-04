const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const {
  createRequest, listRequests, getRequest, transitionRequest,
  getRequestNotifications, markRequestNotificationRead,
} = require('../services/requestService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/notifications', async (req, res, next) => {
  try { res.json(await getRequestNotifications(req.userId, req.query)) } catch (error) { next(error) }
})
router.patch('/notifications/:id/read', async (req, res, next) => {
  try { res.json(await markRequestNotificationRead(req.params.id, req.userId)) } catch (error) { next(error) }
})
router.get('/', async (req, res, next) => {
  try { res.json(await listRequests(req.userId, req.query)) } catch (error) { next(error) }
})
router.post('/', async (req, res, next) => {
  try { res.status(201).json(await createRequest(req.userId, req.body)) } catch (error) { next(error) }
})
router.get('/:id', async (req, res, next) => {
  try { res.json(await getRequest(req.params.id, req.userId)) } catch (error) { next(error) }
})
router.patch('/:id/approve', async (req, res, next) => {
  try { res.json(await transitionRequest(req.params.id, req.userId, 'Approved')) } catch (error) { next(error) }
})
router.patch('/:id/reject', async (req, res, next) => {
  try { res.json(await transitionRequest(req.params.id, req.userId, 'Rejected')) } catch (error) { next(error) }
})
router.patch('/:id/cancel', async (req, res, next) => {
  try { res.json(await transitionRequest(req.params.id, req.userId, 'Cancelled')) } catch (error) { next(error) }
})

module.exports = router
