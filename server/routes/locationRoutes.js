const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const { getLocation, saveLocation, setLocationSharing, deleteLocation } = require('../services/locationService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
router.get('/', async (req, res, next) => {
  try { res.json(await getLocation(req.userId)) } catch (error) { next(error) }
})
router.put('/', async (req, res, next) => {
  try { res.json(await saveLocation(req.userId, req.body)) } catch (error) { next(error) }
})
router.patch('/sharing', async (req, res, next) => {
  try { res.json(await setLocationSharing(req.userId, req.body)) } catch (error) { next(error) }
})
router.delete('/', async (req, res, next) => {
  try { res.json(await deleteLocation(req.userId)) } catch (error) { next(error) }
})

module.exports = router
