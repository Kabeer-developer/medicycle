const express = require('express')
const {
  addMedicine,
  getMedicines,
  getMedicineById,
  updateMedicine,
  deleteMedicine,
  getMedicineStatistics,
  getRecentActivities,
  updateMedicineQuantity,
} = require('../services/medicineService')
const { authMiddleware } = require('../middleware/authMiddleware')

const router = express.Router()

// All medicine routes require authentication
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

// Get dashboard statistics
router.get('/stats', async (req, res) => {
  try {
    const stats = await getMedicineStatistics(req.userId)
    res.json(stats)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// Get recent activities
router.get('/activities', async (req, res) => {
  try {
    const activities = await getRecentActivities(req.userId, 10)
    res.json(activities)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// Get all medicines with filters
router.get('/', async (req, res) => {
  try {
    const filters = {
      status: req.query.status,
      search: req.query.search,
      sortBy: req.query.sortBy,
    }
    if (filters.status && !['Available', 'Expiring', 'Expired'].includes(filters.status)) {
      return res.status(400).json({ error: 'Invalid medicine status' })
    }

    const medicines = await getMedicines(req.userId, filters)
    res.json(medicines)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

// Get single medicine
router.get('/:id', async (req, res) => {
  try {
    const medicine = await getMedicineById(req.params.id, req.userId)
    res.json(medicine)
  } catch (error) {
    res.status(error.status || (error.name === 'CastError' ? 400 : 500)).json({ error: error.message })
  }
})

// Add new medicine
router.post('/', async (req, res) => {
  try {
    const { name, expiryDate, quantity } = req.body

    if (!name || !expiryDate || quantity === undefined) {
      return res.status(400).json({ error: 'Missing required fields' })
    }

    const medicine = await addMedicine(req.userId, req.body)
    res.status(201).json(medicine)
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Update medicine
router.put('/:id', async (req, res) => {
  try {
    const medicine = await updateMedicine(req.params.id, req.userId, req.body)
    res.json(medicine)
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Update medicine quantity
router.patch('/:id/quantity', async (req, res) => {
  try {
    const { quantity } = req.body

    if (quantity === undefined) {
      return res.status(400).json({ error: 'Quantity is required' })
    }

    const medicine = await updateMedicineQuantity(
      req.params.id,
      req.userId,
      quantity
    )
    res.json(medicine)
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

// Delete medicine
router.delete('/:id', async (req, res) => {
  try {
    await deleteMedicine(req.params.id, req.userId)
    res.json({ success: true, message: 'Medicine deleted' })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

module.exports = router
