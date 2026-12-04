const express = require('express')
const multer = require('multer')
const { authMiddleware } = require('../middleware/authMiddleware')
const Scanner = require('../models/Scanner')
const { addMedicine } = require('../services/medicineService')
const {
  uploadImageToCloudinary,
  deleteImageFromCloudinary,
  extractTextFromImage,
  extractMedicineInfo,
} = require('../services/scannerService')

const router = express.Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true)
    } else {
      cb(new Error('Only image files are allowed'))
    }
  },
})

router.use(authMiddleware)

router.post('/upload', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' })
    }

    const scanner = new Scanner({
      userId: req.userId,
      imageUrl: '', // Will be set after upload
      status: 'pending',
    })

    const cloudinaryResult = await uploadImageToCloudinary(req.file.buffer)

    scanner.imageUrl = cloudinaryResult.url
    scanner.cloudinaryPublicId = cloudinaryResult.publicId

    const ocrText = await extractTextFromImage(req.file.buffer)
    const extractedData = await extractMedicineInfo(
      cloudinaryResult.url, ocrText, req.file.buffer, req.file.mimetype
    )
    scanner.ocrText = extractedData.ocrText
    scanner.extractedData = extractedData
    scanner.extractionMethod = extractedData.extractionMethod
    scanner.warnings = extractedData.warnings

    await scanner.save()

    res.status(201).json({
      scannerId: scanner._id,
      imageUrl: scanner.imageUrl,
      extractedData: scanner.extractedData,
      ocrText: scanner.ocrText,
      confidence: scanner.extractedData.confidence,
      extractionMethod: scanner.extractionMethod,
      warnings: scanner.warnings,
    })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

router.get('/history', async (req, res) => {
  try {
    const scanners = await Scanner.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('imageUrl extractedData status createdAt')

    res.json(scanners)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

router.get('/:scannerId', async (req, res) => {
  try {
    const scanner = await Scanner.findOne({
      _id: req.params.scannerId,
      userId: req.userId,
    })

    if (!scanner) {
      return res.status(404).json({ error: 'Scan not found' })
    }

    res.json({
      scannerId: scanner._id,
      imageUrl: scanner.imageUrl,
      ocrText: scanner.ocrText,
      extractedData: scanner.extractedData,
      correctedData: scanner.correctedData,
      status: scanner.status,
      medicineId: scanner.medicineId,
      extractionMethod: scanner.extractionMethod,
      warnings: scanner.warnings,
    })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

router.put('/:scannerId', async (req, res) => {
  try {
    const { correctedData, action } = req.body

    const scanner = await Scanner.findOne({
      _id: req.params.scannerId,
      userId: req.userId,
    })

    if (!scanner) {
      return res.status(404).json({ error: 'Scan not found' })
    }

    if (action === 'confirm' && correctedData) {
      scanner.correctedData = correctedData
      scanner.status = 'confirmed'
      await scanner.save()

      return res.json({
        message: 'Scan confirmed',
        scannerId: scanner._id,
        correctedData: scanner.correctedData,
      })
    }

    if (action === 'save' && correctedData) {
      const medicineData = {
        ...correctedData,
        imageUrl: scanner.imageUrl,
      }

      const medicine = await addMedicine(req.userId, medicineData)
      scanner.medicineId = medicine._id
      scanner.status = 'saved'
      await scanner.save()

      return res.json({
        message: 'Medicine saved to inventory',
        medicineId: medicine._id,
        scannerId: scanner._id,
      })
    }

    if (action === 'discard') {
      if (scanner.cloudinaryPublicId) {
        await deleteImageFromCloudinary(scanner.cloudinaryPublicId)
      }

      scanner.status = 'discarded'
      await scanner.save()

      return res.json({ message: 'Scan discarded', scannerId: scanner._id })
    }

    res.status(400).json({ error: 'Invalid action' })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

router.delete('/:scannerId', async (req, res) => {
  try {
    const scanner = await Scanner.findOne({
      _id: req.params.scannerId,
      userId: req.userId,
    })

    if (!scanner) {
      return res.status(404).json({ error: 'Scan not found' })
    }

    if (scanner.cloudinaryPublicId) {
      await deleteImageFromCloudinary(scanner.cloudinaryPublicId)
    }

    await Scanner.deleteOne({ _id: req.params.scannerId })

    res.json({ message: 'Scan deleted', scannerId: req.params.scannerId })
  } catch (error) {
    res.status(400).json({ error: error.message })
  }
})

module.exports = router
