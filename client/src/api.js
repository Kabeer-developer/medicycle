const API_BASE_URL = import.meta.env?.VITE_API_URL || '/api'
const CACHE_PREFIX = 'medicycle:offline:'
const PENDING_PREFIX = 'medicycle:pending:'
const mutationRequests = new Map()
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function dispatch(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }))
}

function currentUserId() {
  try {
    const user = JSON.parse(localStorage.getItem('user') || 'null')
    return user?._id || user?.id || null
  } catch {
    return null
  }
}

function scopedKey(prefix, userId, key) {
  return `${prefix}${encodeURIComponent(userId)}:${encodeURIComponent(key)}`
}

function readCachedResponse(path) {
  const userId = currentUserId()
  if (!userId) return null

  try {
    const entry = JSON.parse(sessionStorage.getItem(scopedKey(CACHE_PREFIX, userId, path)) || 'null')
    if (!entry || !Object.hasOwn(entry, 'data') || !Number.isFinite(entry.savedAt)) return null
    dispatch('medicycle:stale-data', { savedAt: entry.savedAt })
    return entry.data
  } catch {
    return null
  }
}

function cacheResponse(path, data) {
  const userId = currentUserId()
  if (!userId) return

  try {
    const serialized = JSON.stringify({ data, savedAt: Date.now() })
    if (serialized.length <= 750_000) {
      sessionStorage.setItem(scopedKey(CACHE_PREFIX, userId, path), serialized)
    }
  } catch {
    // A successful API response must not fail because the optional offline cache is full.
  }
}

function hash(value) {
  let first = 2166136261
  let second = 5381
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charCodeAt(index)
    first ^= character
    first = Math.imul(first, 16777619)
    second = ((second << 5) + second) ^ character
  }
  return `${value.length}-${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`
}

function getPendingKey(method, path, body) {
  const userId = currentUserId()
  const createKey = () => globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  if (!userId) return createKey()

  const signature = hash(`${method}\n${path}\n${typeof body === 'string' ? body : ''}`)
  const storageKey = scopedKey(PENDING_PREFIX, userId, `${method}:${signature}`)

  try {
    const existing = sessionStorage.getItem(storageKey)
    if (existing) return existing
    const key = createKey()
    sessionStorage.setItem(storageKey, key)
    return key
  } catch {
    return createKey()
  }
}

function clearPendingKey(method, path, body) {
  const userId = currentUserId()
  if (!userId) return

  const signature = hash(`${method}\n${path}\n${typeof body === 'string' ? body : ''}`)
  try {
    sessionStorage.removeItem(scopedKey(PENDING_PREFIX, userId, `${method}:${signature}`))
  } catch {
    // Storage cleanup is best-effort; the server still scopes keys by user and expires them.
  }
}

export function clearOfflineData(userId = currentUserId()) {
  if (!userId) return

  const prefixes = [
    scopedKey(CACHE_PREFIX, userId, ''),
    scopedKey(PENDING_PREFIX, userId, ''),
  ]
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index)
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) {
        sessionStorage.removeItem(key)
      }
    }
    dispatch('medicycle:clear-stale-data')
  } catch {
    // Storage cleanup is best-effort during logout.
  }
}

function offlineError() {
  return new Error('You are offline. Changes are not queued; reconnect before trying again.')
}

async function request(path, options, method) {
  if (!SAFE_METHODS.has(method) && typeof navigator !== 'undefined' && !navigator.onLine) {
    throw offlineError()
  }

  const { offlineFallback = true, ...fetchOptions } = options
  if (method === 'GET' && typeof navigator !== 'undefined' && !navigator.onLine) {
    const cached = offlineFallback ? readCachedResponse(path) : null
    if (cached !== null) return cached
    throw new Error('You are offline, and no saved data is available.')
  }

  const headers = new Headers(fetchOptions.headers || {})
  const token = localStorage.getItem('accessToken')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let idempotencyKey
  if (!SAFE_METHODS.has(method)) {
    idempotencyKey = headers.get('Idempotency-Key') || getPendingKey(method, path, fetchOptions.body)
    headers.set('Idempotency-Key', idempotencyKey)
  }

  const maxAttempts = method === 'GET' ? 3 : 1
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch(`${API_BASE_URL}${path}`, {
        ...fetchOptions,
        method,
        headers,
      })
      const body = response.status === 204 ? null : await response.json()

      if (response.ok) {
        if (method === 'GET' && offlineFallback &&
            !response.headers.get('Cache-Control')?.toLowerCase().includes('no-store')) {
          cacheResponse(path, body)
        }
        if (idempotencyKey) clearPendingKey(method, path, fetchOptions.body)
        return body
      }

      const error = new Error(body?.error || `API request failed with status ${response.status}.`)
      error.status = response.status
      if (idempotencyKey && response.status < 500) clearPendingKey(method, path, fetchOptions.body)

      if (method === 'GET' && [502, 503, 504].includes(response.status) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)))
        continue
      }
      throw error
    } catch (error) {
      if (error.name === 'AbortError') throw error
      if (error.status) throw error
      if (!(error instanceof TypeError)) throw error

      if (method === 'GET' && attempt < maxAttempts - 1 &&
          (typeof navigator === 'undefined' || navigator.onLine)) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (2 ** attempt)))
        continue
      }
      if (method === 'GET' && offlineFallback) {
        const cached = readCachedResponse(path)
        if (cached !== null) return cached
        throw new Error('Unable to reach the server, and no saved data is available.', { cause: error })
      }
      if (method === 'GET') throw new Error('Unable to reach the server.', { cause: error })
      throw new Error(
        'The server response could not be confirmed. Refresh before retrying to avoid duplicate changes.',
        { cause: error },
      )
    }
  }

  throw new Error('Unable to complete the request.')
}

export async function authenticatedRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase()
  const bodySignature = typeof options.body === 'string' ? options.body : ''
  const requestKey = `${method}:${path}:${hash(bodySignature)}`

  if (!SAFE_METHODS.has(method) && !options.signal && mutationRequests.has(requestKey)) {
    return mutationRequests.get(requestKey)
  }

  const pendingRequest = request(path, options, method)
  if (SAFE_METHODS.has(method) || options.signal) return pendingRequest

  mutationRequests.set(requestKey, pendingRequest)
  try {
    return await pendingRequest
  } finally {
    if (mutationRequests.get(requestKey) === pendingRequest) mutationRequests.delete(requestKey)
  }
}

export async function getHealth() {
  const response = await fetch(`${API_BASE_URL}/health`)
  const body = await response.json()

  if (!response.ok) {
    throw new Error(body.error || `API request failed with status ${response.status}.`)
  }

  return body
}
