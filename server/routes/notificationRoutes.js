const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const {
  getNotifications, getUnreadCount, getNotificationPreferences,
  updateNotificationPreferences, markNotificationRead, markAllNotificationsRead,
} = require('../services/notificationService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/unread-count', async (req, res, next) => {
  try { res.json(await getUnreadCount(req.userId)) } catch (error) { next(error) }
})
router.get('/preferences', async (req, res, next) => {
  try { res.json(await getNotificationPreferences(req.userId)) } catch (error) { next(error) }
})
router.put('/preferences', async (req, res, next) => {
  try { res.json(await updateNotificationPreferences(req.userId, req.body)) } catch (error) { next(error) }
})
router.patch('/read-all', async (req, res, next) => {
  try { res.json(await markAllNotificationsRead(req.userId)) } catch (error) { next(error) }
})
router.get('/', async (req, res, next) => {
  try { res.json(await getNotifications(req.userId, req.query)) } catch (error) { next(error) }
})
router.patch('/:id/read', async (req, res, next) => {
  try { res.json(await markNotificationRead(req.params.id, req.userId)) } catch (error) { next(error) }
})

module.exports = router
