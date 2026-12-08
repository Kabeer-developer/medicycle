const express = require('express')
const multer = require('multer')
const mongoose = require('mongoose')
const { authMiddleware, requireRole } = require('../middleware/authMiddleware')
const organizationService = require('../services/organizationService')

const router = express.Router()
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    if (['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype)) callback(null, true)
    else callback(new Error('Only PDF, JPEG, and PNG verification documents are accepted.'))
  },
})

function documentUpload(req, res, next) {
  upload.single('document')(req, res, (error) => {
    if (error) {
      error.status = 400
      return next(error)
    }
    next()
  })
}

async function sendDocument(res, result, next) {
  try {
    const files = await result.bucket.find({ _id: result.document._id }).toArray()
    if (!files.length) {
      const error = new Error('Verification document not found in storage.')
      error.status = 404
      throw error
    }
    const safeName = result.document.fileName.replace(/["\\\r\n]/g, '_')
    res.set({
      'Cache-Control': 'no-store',
      'Content-Type': result.document.contentType,
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'X-Content-Type-Options': 'nosniff',
    })
    const stream = result.bucket.openDownloadStream(new mongoose.Types.ObjectId(result.document._id))
    stream.once('error', next)
    stream.pipe(res)
  } catch (error) {
    next(error)
  }
}

router.use(authMiddleware)
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

router.get('/me', async (req, res, next) => {
  try { res.json(await organizationService.getMyOrganization(req.userId)) } catch (error) { next(error) }
})
router.post('/', async (req, res, next) => {
  try { res.status(201).json(await organizationService.registerOrganization(req.userId, req.body)) } catch (error) { next(error) }
})
router.put('/me', async (req, res, next) => {
  try { res.json(await organizationService.updateOrganizationProfile(req.userId, req.body)) } catch (error) { next(error) }
})
router.get('/me/dashboard', async (req, res, next) => {
  try { res.json(await organizationService.getOrganizationDashboard(req.userId)) } catch (error) { next(error) }
})
router.post('/me/inventory', async (req, res, next) => {
  try { res.json(await organizationService.addOrganizationInventory(req.userId, req.body)) } catch (error) { next(error) }
})
router.delete('/me/inventory/:medicineId', async (req, res, next) => {
  try { res.json(await organizationService.removeOrganizationInventory(req.userId, req.params.medicineId)) } catch (error) { next(error) }
})
router.post('/me/documents', documentUpload, async (req, res, next) => {
  try { res.status(201).json(await organizationService.uploadVerificationDocument(req.userId, req.file)) } catch (error) { next(error) }
})
router.get('/me/documents/:documentId', async (req, res, next) => {
  try {
    const result = await organizationService.documentForOwner(req.userId, req.params.documentId)
    await sendDocument(res, result, next)
  } catch (error) { next(error) }
})
router.delete('/me/documents/:documentId', async (req, res, next) => {
  try { res.json(await organizationService.removeVerificationDocument(req.userId, req.params.documentId)) } catch (error) { next(error) }
})

router.get('/admin', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await organizationService.listOrganizationsForAdmin(req.userId, req.query)) } catch (error) { next(error) }
})
router.get('/admin/:id/documents/:documentId', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try {
    const result = await organizationService.documentForAdmin(req.userId, req.params.id, req.params.documentId)
    await sendDocument(res, result, next)
  } catch (error) { next(error) }
})
router.patch('/admin/:id/verification', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await organizationService.reviewOrganization(req.userId, req.params.id, req.body)) } catch (error) { next(error) }
})
router.patch('/admin/:id/suspension', requireRole('ADMIN', 'SUPERADMIN'), async (req, res, next) => {
  try { res.json(await organizationService.setOrganizationSuspension(req.userId, req.params.id, req.body)) } catch (error) { next(error) }
})

module.exports = router
