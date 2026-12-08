# Production Deployment

This runbook describes a provider-neutral deployment: run the Express API on a Node.js host, publish the Vite `client/dist` directory on an HTTPS static host, and use MongoDB Atlas, Cloudinary, and Gemini for the configured integrations. No deployment provider or live credentials are assumed by this repository.

Use a Node.js version supported by the installed Vite 8 toolchain (Node 22.12 or newer is recommended) for builds and the API runtime.

## 1. Prepare production services

1. Create a MongoDB Atlas database and a dedicated application database user. Restrict its network access to the API host's outbound addresses where possible; avoid broad public allowlists. Enable backups and TLS.
2. Create a Cloudinary account and API credentials. Keep the API secret on the server only.
3. Configure a Gemini API key and usage limits. The application uses `GOOGLE_API_KEY` or `GEMINI_API_KEY`.
4. Deploy the API and frontend on HTTPS origins. The frontend must be configured for SPA history fallback to `index.html`; serve `service-worker.js` from the frontend origin root.

## 2. Configure the API host

Set these variables in the hosting provider's secret/environment manager. Do not commit production values or put server credentials in `client/.env`, `VITE_*`, build arguments, or frontend hosting settings.

| Variable | Required | Notes |
|---|---|---|
| `NODE_ENV` | Yes | Set to `production`; startup validates required production settings. |
| `PORT` | Host-specific | Use the port supplied by the platform; defaults to `5000`. |
| `MONGODB_URI` | Yes | Atlas connection string; encode reserved characters in credentials. |
| `JWT_SECRET` | Yes | At least 32 characters; use a unique, high-entropy secret. Rotating it invalidates issued tokens. |
| `CLIENT_URL` | Yes | Exact HTTPS frontend origin, such as `https://medicycle.example`; do not include a path. |
| `TRUST_PROXY_HOPS` | If proxied | Set to the exact number of trusted reverse-proxy hops (commonly `1`); leave `0` when directly exposed. |
| `CLOUDINARY_CLOUD_NAME` | Yes | Server-side Cloudinary configuration. |
| `CLOUDINARY_API_KEY` | Yes | Server-side Cloudinary configuration. |
| `CLOUDINARY_API_SECRET` | Yes | Secret; never expose to the frontend. |
| `GOOGLE_API_KEY` or `GEMINI_API_KEY` | Yes | Server-side Gemini access key. |
| `GEMINI_MODEL` | Optional | Overrides the model configured in the server. |

Production startup fails when the database URI, strong JWT secret, HTTPS client origin, Cloudinary credentials, or Gemini key is missing. CORS allows the configured `CLIENT_URL` only. Set `TRUST_PROXY_HOPS` accurately so login throttling sees the client address without trusting spoofed forwarding headers.

Use the backend start command:

```powershell
Set-Location server
npm ci --omit=dev
npm start
```

Configure the platform's readiness probe as `GET /api/health/ready`. `GET /api/health` is a liveness/status endpoint and can return HTTP 200 while MongoDB is disconnected; readiness returns HTTP 503 until the database is connected. Mongoose creates indexes declared by its schemas; startup explicitly awaits the operational TTL and uniqueness indexes used by background jobs and sessions. For large production collections, schedule and review index builds before rollout rather than relying on a first-traffic build.

## 3. Build and publish the frontend

The frontend is a static application. `VITE_API_URL` is public build-time configuration, not a secret:

- If the frontend host proxies `/api` to the backend on the same origin, omit it and the client uses `/api`.
- If frontend and API are on separate origins, set it to the API base URL ending in `/api`, for example `https://api.medicycle.example/api`.

Build and publish `client/dist`:

```powershell
Set-Location client
npm ci
$env:VITE_API_URL = "https://api.medicycle.example/api"
npm run build
```

The build verifies the SPA entry point and offline worker exist and rejects known server-only environment variable names in generated output. `VITE_*` values are included in public assets; never use them for credentials. The service worker requires HTTPS in production and caches the application shell/static assets only, not API responses.

## 4. Configure API docs and security

- Keep all API, database, Cloudinary, and Gemini secrets in the API host's secret manager.
- Use a unique JWT secret per environment. Deploying a new secret logs out existing sessions.
- Limit Atlas network access and database privileges; use a dedicated database and service account.
- Keep Cloudinary and Gemini keys restricted to the required project. Configure quotas and rotate compromised keys.
- Use a single exact HTTPS `CLIENT_URL`; update it when the frontend domain changes.
- Keep `TRUST_PROXY_HOPS` aligned with the actual proxy chain.
- Production server errors return a generic message and request ID; not-found and known parser/ORM errors are sanitized. Structured logs contain request IDs, method, API route prefix, status, and duration; they omit request bodies, path parameters, query strings, tokens, and client IPs.
- Schema indexes are declared in Mongoose models and initialized by the server. Review index changes and take a backup before production schema changes.

## 5. Production smoke test

After deployment, verify liveness and readiness:

```powershell
curl.exe -fsS https://api.medicycle.example/api/health
curl.exe -fsS https://api.medicycle.example/api/health/ready
```

Then verify the exact frontend origin is permitted by CORS, register and log in using a test account, and exercise an inventory save, an image/OCR upload, Gemini-backed assistance, and the complete donation/request/reservation/handover flow with test data. Confirm the frontend is served over HTTPS, routes load after refresh, and browser developer tools show no failed API requests or exposed secret values. Repeat the UI check at desktop and mobile viewport sizes.

Do not use real patient information or medicine transactions for smoke tests. Remove test accounts and records according to the deployment's data-retention policy.

## 6. Rollback

Keep the previous frontend artifact and API release available until smoke tests pass. If a release fails, restore the prior frontend build and API version, then check readiness and the request IDs in the provider logs. Do not roll back database indexes or data changes blindly; restore a verified backup or apply a reviewed forward fix.

