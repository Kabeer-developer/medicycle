function validateProductionConfig({
  mongoUri,
  jwtSecret,
  clientUrl,
  cloudinaryConfigured,
  geminiConfigured,
}) {
  if (typeof mongoUri !== 'string' || !mongoUri.trim()) {
    throw new Error('MONGODB_URI is required in production.')
  }
  if (typeof jwtSecret !== 'string' || jwtSecret.trim().length < 32) {
    throw new Error('Production JWT_SECRET must be configured with at least 32 characters.')
  }
  if (!cloudinaryConfigured) {
    throw new Error('Cloudinary credentials are required in production.')
  }
  if (!geminiConfigured) {
    throw new Error('GOOGLE_API_KEY or GEMINI_API_KEY is required in production.')
  }

  let frontendUrl
  try {
    frontendUrl = new URL(clientUrl)
  } catch {
    throw new Error('CLIENT_URL must be the HTTPS origin of the production frontend.')
  }
  if (frontendUrl.protocol !== 'https:' || frontendUrl.origin !== clientUrl.replace(/\/$/, '')) {
    throw new Error('CLIENT_URL must be the HTTPS origin of the production frontend.')
  }
}

module.exports = { validateProductionConfig }
