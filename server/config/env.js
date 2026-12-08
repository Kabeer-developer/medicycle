const path = require('node:path')
const dotenv = require('dotenv')
const { validateProductionConfig } = require('./productionConfig')

dotenv.config({ path: path.resolve(__dirname, '..', '.env') })

const nodeEnv = process.env.NODE_ENV || 'development'
const port = Number(process.env.PORT || 5000)
const mongoUri = process.env.MONGODB_URI?.trim() || ''
const jwtSecret = process.env.JWT_SECRET?.trim() || ''
const clientUrl = process.env.CLIENT_URL?.trim() || ''
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0)
const cloudinaryConfigured = [
  process.env.CLOUDINARY_CLOUD_NAME,
  process.env.CLOUDINARY_API_KEY,
  process.env.CLOUDINARY_API_SECRET,
].every((value) => typeof value === 'string' && value.trim().length > 0)
const geminiConfigured = [process.env.GOOGLE_API_KEY, process.env.GEMINI_API_KEY]
  .some((value) => typeof value === 'string' && value.trim().length > 0)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 10) {
  throw new Error('TRUST_PROXY_HOPS must be an integer between 0 and 10.')
}

if (nodeEnv === 'production') {
  validateProductionConfig({
    mongoUri, jwtSecret, clientUrl, cloudinaryConfigured, geminiConfigured,
  })
}

module.exports = {
  clientUrl: clientUrl || 'http://localhost:5173',
  mongoUri,
  nodeEnv,
  port,
  trustProxyHops,
}
