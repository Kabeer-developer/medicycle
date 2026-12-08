# MediCycle client

The client is a React/Vite single-page application. During local development,
the Vite server proxies `/api` to `http://localhost:5000`.

## Commands

```powershell
npm install
npm run dev
npm test
npm run lint
npm run build
```

`npm test` runs the network-status component tests and native Node tests for API
cache, retry, and offline-write behavior. The production build verifies that
the SPA entry point and offline worker exist and that known server-only
environment variable names are absent from generated assets.

## Production configuration

Set `VITE_API_URL` at build time only when the API is on a different origin.
Use the full API base URL ending in `/api`, for example
`https://api.medicycle.example/api`. This value is public and is embedded in
the frontend bundle; never put credentials in any `VITE_*` variable.

Publish the generated `dist` directory from an HTTPS host configured to serve
`index.html` for SPA routes. The service worker caches the app shell/static
assets after an online visit; it does not cache API responses or queue writes.
See the root [deployment runbook](../DEPLOYMENT.md) and [user guide](../USER_GUIDE.md).
