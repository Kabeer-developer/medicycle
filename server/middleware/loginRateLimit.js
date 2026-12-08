const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 10
const attemptsByAddress = new Map()

function resetLoginAttempts() {
  attemptsByAddress.clear()
}

function loginRateLimit(req, res, next) {
  const now = Date.now()
  const address = req.ip || req.socket.remoteAddress || 'unknown'
  const attempts = (attemptsByAddress.get(address) || []).filter((timestamp) => now - timestamp < WINDOW_MS)
  if (attempts.length >= MAX_ATTEMPTS) {
    const retryAfter = Math.max(1, Math.ceil((attempts[0] + WINDOW_MS - now) / 1000))
    res.set('Retry-After', String(retryAfter))
    return res.status(429).json({ error: 'Too many sign-in attempts. Try again later.' })
  }
  attempts.push(now)
  attemptsByAddress.set(address, attempts)
  if (attemptsByAddress.size > 10000) {
    for (const [key, timestamps] of attemptsByAddress) {
      if (!timestamps.some((timestamp) => now - timestamp < WINDOW_MS)) attemptsByAddress.delete(key)
    }
  }
  next()
}

module.exports = { loginRateLimit, resetLoginAttempts }
