const express = require('express')
const { authMiddleware } = require('../middleware/authMiddleware')
const {
  createDonation, editDonation, cancelDonation, getDonation, browseDonations, browseNearbyDonations,
} = require('../services/donationService')

const router = express.Router()
router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/', async (req, res, next) => {
  try { res.json(await browseDonations(req.userId, req.query)) } catch (error) { next(error) }
})
router.post('/nearby', async (req, res, next) => {
  try { res.json(await browseNearbyDonations(req.userId, req.body)) } catch (error) { next(error) }
})
router.post('/', async (req, res, next) => {
  try { res.status(201).json(await createDonation(req.userId, req.body)) } catch (error) { next(error) }
})
router.get('/:id', async (req, res, next) => {
  try { res.json(await getDonation(req.params.id, req.userId)) } catch (error) { next(error) }
})
router.put('/:id', async (req, res, next) => {
  try { res.json(await editDonation(req.params.id, req.userId, req.body)) } catch (error) { next(error) }
})
router.patch('/:id/cancel', async (req, res, next) => {
  try { res.json(await cancelDonation(req.params.id, req.userId)) } catch (error) { next(error) }
})

module.exports = router
