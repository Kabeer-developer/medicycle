const CACHE_NAME = 'medicycle-shell-v1'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add('/index.html'))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('medicycle-shell-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)

  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedShell = await caches.match('/index.html')
        return cachedShell || Response.error()
      }),
    )
    return
  }

  if (url.pathname.startsWith('/assets/') ||
      url.pathname === '/favicon.svg' ||
      url.pathname === '/icons.svg') {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        const networkResponse = fetch(request)
        event.waitUntil(networkResponse.then((response) => {
          if (!response.ok) return undefined
          return caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()))
        }))
        return networkResponse
      }),
    )
  }
})
