const assert = require('node:assert/strict')
const { test } = require('node:test')
const { validateProductionConfig } = require('../config/productionConfig')

const validConfig = {
  mongoUri: 'mongodb+srv://app-user:synthetic-password@cluster.example/medicycle',
  jwtSecret: 'synthetic-production-secret-with-more-than-32-characters',
  clientUrl: 'https://medicycle.example',
  cloudinaryConfigured: true,
  geminiConfigured: true,
}

test('production configuration accepts complete HTTPS deployment settings', () => {
  assert.doesNotThrow(() => validateProductionConfig(validConfig))
})

test('production configuration rejects missing services, weak secrets, and non-HTTPS origins', () => {
  assert.throws(() => validateProductionConfig({ ...validConfig, mongoUri: '' }), /MONGODB_URI/)
  assert.throws(() => validateProductionConfig({ ...validConfig, jwtSecret: 'too-short' }), /JWT_SECRET/)
  assert.throws(() => validateProductionConfig({ ...validConfig, cloudinaryConfigured: false }), /Cloudinary/)
  assert.throws(() => validateProductionConfig({ ...validConfig, geminiConfigured: false }), /GEMINI_API_KEY/)
  assert.throws(() => validateProductionConfig({ ...validConfig, clientUrl: 'http://medicycle.example' }), /HTTPS/)
  assert.throws(() => validateProductionConfig({ ...validConfig, clientUrl: 'https://medicycle.example/path' }), /HTTPS/)
})
