const assert = require('node:assert/strict')
const { after, before, test } = require('node:test')
const { performance } = require('node:perf_hooks')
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

test('health API responds to concurrent requests within the latency and payload budget', async (t) => {
  const timings = await Promise.all(Array.from({ length: 25 }, async () => {
    const startedAt = performance.now()
    const response = await fetch(`${baseUrl}/api/health`)
    const body = await response.text()
    const elapsed = performance.now() - startedAt

    assert.equal(response.status, 200)
    assert.ok(Buffer.byteLength(body) <= 4096, 'health payload should remain under 4 KiB')
    return elapsed
  }))

  timings.sort((left, right) => left - right)
  const p95 = timings[Math.ceil(timings.length * 0.95) - 1]
  t.diagnostic(`Concurrent health API p95: ${p95.toFixed(1)} ms`)
  assert.ok(p95 < 1500, `health API p95 was ${p95.toFixed(1)} ms; expected under 1500 ms`)
})
