const assert = require('node:assert/strict')
const { after, before, test } = require('node:test')
const { createApp } = require('../app')

let server
let baseUrl

before(async () => {
  server = createApp().listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  })
})

test('health endpoint reports API status and database connection state', async () => {
  const response = await fetch(`${baseUrl}/api/health`)
  const body = await response.json()

  assert.equal(response.status, 200)
  assert.match(response.headers.get('x-request-id'), /^[0-9a-f-]{36}$/i)
  assert.equal(body.status, 'ok')
  assert.equal(body.service, 'medicycle-api')
  assert.ok(['connected', 'disconnected'].includes(body.database))
  assert.ok(Number.isNaN(Date.parse(body.timestamp)) === false)
})

test('readiness endpoint reports unavailable when MongoDB is disconnected', async () => {
  const response = await fetch(`${baseUrl}/api/health/ready`)
  const body = await response.json()

  assert.equal(response.status, body.database === 'connected' ? 200 : 503)
  assert.equal(body.status, body.database === 'connected' ? 'ok' : 'unavailable')
})

test('unknown API routes return a JSON 404 error', async () => {
  const response = await fetch(`${baseUrl}/api/not-a-route`)
  const body = await response.json()

  assert.equal(response.status, 404)
  assert.match(body.error, /Route not found/)
})
