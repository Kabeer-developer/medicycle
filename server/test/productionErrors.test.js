const assert = require('node:assert/strict')
const { test } = require('node:test')

process.env.NODE_ENV = 'production'
process.env.MONGODB_URI = 'mongodb://localhost/medicycle-test'
process.env.JWT_SECRET = 'synthetic-production-secret-with-more-than-32-characters'
process.env.CLIENT_URL = 'https://medicycle.example'
process.env.CLOUDINARY_CLOUD_NAME = 'synthetic-cloud'
process.env.CLOUDINARY_API_KEY = 'synthetic-key'
process.env.CLOUDINARY_API_SECRET = 'synthetic-secret'
process.env.GOOGLE_API_KEY = 'synthetic-gemini-key'

const { errorHandler } = require('../middleware/errorHandler')
const { requestLogger } = require('../middleware/requestLogger')

function handleError(error) {
  const response = {
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
  errorHandler(error, { requestId: 'request-123' }, response, (nextError) => {
    throw nextError
  })
  return response
}

test('production server errors hide details and return a request ID', () => {
  const originalError = console.error
  console.error = () => {}

  try {
    const response = handleError(new Error('database connection credentials'))

    assert.equal(response.statusCode, 500)
    assert.deepEqual(response.body, {
      error: 'Internal server error',
      requestId: 'request-123',
    })
  } finally {
    console.error = originalError
  }
})

test('production not-found errors do not reflect the requested URL', () => {
  const error = new Error('Route not found: /api/private?token=example')
  error.status = 404

  const response = handleError(error)

  assert.equal(response.statusCode, 404)
  assert.deepEqual(response.body, { error: 'Not found.' })
})

test('production request logs retain route prefixes but omit path parameters and queries', () => {
  const entries = []
  const originalInfo = console.info
  let finishRequest
  console.info = (entry) => entries.push(JSON.parse(entry))

  try {
    const response = {
      statusCode: 200,
      setHeader() {},
      once(event, callback) {
        finishRequest = callback
      },
    }

    requestLogger({
      method: 'GET',
      path: '/api/auth/verify/synthetic-token?token=synthetic-token',
    }, response, () => {})
    finishRequest()

    assert.equal(entries[0].route, '/api/auth')
    assert.equal(JSON.stringify(entries[0]).includes('synthetic-token'), false)
  } finally {
    console.info = originalInfo
  }
})
