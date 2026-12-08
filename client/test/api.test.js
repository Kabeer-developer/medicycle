import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { authenticatedRequest } from '../src/api.js'

const originalGlobals = new Map()

function installGlobal(name, value) {
  if (!originalGlobals.has(name)) {
    originalGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
  }
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
}

function installBrowser({ online = true, user = { _id: 'offline-user' }, storage = new Map() } = {}) {
  const localStorage = new Map([['user', JSON.stringify(user)]])
  const listeners = []
  installGlobal('navigator', { onLine: online })
  installGlobal('localStorage', {
    getItem: (key) => localStorage.get(key) || null,
    setItem: (key, value) => localStorage.set(key, String(value)),
    removeItem: (key) => localStorage.delete(key),
  })
  installGlobal('sessionStorage', {
    getItem: (key) => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
    get length() { return storage.size },
    key: (index) => Array.from(storage.keys())[index] || null,
  })
  installGlobal('window', {
    dispatchEvent: (event) => {
      listeners.push(event)
      return true
    },
  })
  installGlobal('CustomEvent', class {
    constructor(type, options) {
      this.type = type
      this.detail = options?.detail
    }
  })
  return { listeners, storage }
}

function jsonResponse(data, status = 200, headers = new Headers()) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    json: async () => data,
  }
}

afterEach(() => {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globalThis[name]
  }
  originalGlobals.clear()
})

test('offline GETs return user-scoped cached data and announce that it is stale', async () => {
  const { listeners, storage } = installBrowser({ online: false })
  storage.set(
    'medicycle:offline:offline-user:%2Fmedicines',
    JSON.stringify({ data: [{ _id: 'medicine-1' }], savedAt: Date.now() - 60_000 }),
  )
  let fetchCount = 0
  installGlobal('fetch', async () => {
    fetchCount += 1
    throw new TypeError('Network unavailable')
  })

  const result = await authenticatedRequest('/medicines')

  assert.deepEqual(result, [{ _id: 'medicine-1' }])
  assert.equal(fetchCount, 0)
  assert.equal(listeners[0].type, 'medicycle:stale-data')
})

test('GET requests retry transient network failures with bounded attempts', async () => {
  installBrowser()
  let fetchCount = 0
  installGlobal('fetch', async () => {
    fetchCount += 1
    if (fetchCount < 3) throw new TypeError('Temporary network failure')
    return jsonResponse({ status: 'fresh' })
  })

  assert.deepEqual(await authenticatedRequest('/health'), { status: 'fresh' })
  assert.equal(fetchCount, 3)
})

test('no-store API responses are never saved for offline fallback', async () => {
  installBrowser()
  installGlobal('fetch', async () => jsonResponse(
    { private: true },
    200,
    new Headers({ 'Cache-Control': 'no-store' }),
  ))

  assert.deepEqual(await authenticatedRequest('/private'), { private: true })
  Object.defineProperty(globalThis.navigator, 'onLine', { value: false })
  await assert.rejects(authenticatedRequest('/private'), /no saved data is available/)
})

test('offline mutations are rejected and never queued or sent', async () => {
  installBrowser({ online: false })
  let fetchCount = 0
  installGlobal('fetch', async () => {
    fetchCount += 1
    return jsonResponse({})
  })

  await assert.rejects(
    authenticatedRequest('/reservations', { method: 'POST', body: '{"requestId":"x"}' }),
    /Changes are not queued/,
  )
  assert.equal(fetchCount, 0)
})

test('mutation retries reuse an idempotency key after an unconfirmed network result', async () => {
  installBrowser()
  const receivedKeys = []
  let fetchCount = 0
  installGlobal('fetch', async (_url, options) => {
    fetchCount += 1
    receivedKeys.push(new Headers(options.headers).get('Idempotency-Key'))
    if (fetchCount === 1) throw new TypeError('Response lost')
    return jsonResponse({ created: true })
  })

  await assert.rejects(
    authenticatedRequest('/reservations', { method: 'POST', body: '{"requestId":"request-1"}' }),
    /response could not be confirmed/,
  )
  assert.deepEqual(
    await authenticatedRequest('/reservations', { method: 'POST', body: '{"requestId":"request-1"}' }),
    { created: true },
  )

  assert.equal(receivedKeys.length, 2)
  assert.ok(receivedKeys[0])
  assert.equal(receivedKeys[0], receivedKeys[1])
})
