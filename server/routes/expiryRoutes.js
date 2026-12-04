const express = require('express')
const mongoose = require('mongoose')
const { authMiddleware } = require('../middleware/authMiddleware')
const { getExpiryDashboard } = require('../services/expiryService')
const ExpiryReminder = require('../models/ExpiryReminder')

const router = express.Router()
router.use(authMiddleware)

router.get('/', async (req, res, next) => {
  try {
    res.json(await getExpiryDashboard(req.userId))
  } catch (error) {
    next(error)
  }
})

router.patch('/reminders/:id/read', async (req, res, next) => {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) {
      return res.status(400).json({ error: 'Invalid reminder ID' })
    }
    const reminder = await ExpiryReminder.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId },
      { $set: { readAt: new Date() } },
      { new: true }
    )
    if (!reminder) return res.status(404).json({ error: 'Reminder not found' })
    res.json(reminder)
  } catch (error) {
    next(error)
  }
})

module.exports = router
