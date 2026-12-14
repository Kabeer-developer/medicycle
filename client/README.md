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

`npm test` runs the frontend component tests and native Node tests for API
cache, retry, and offline-write behavior. The production build verifies that
the SPA entry point and offline worker exist and that known server-only
environment variable names are absent from generated assets.

## Frontend architecture and audit

`MainApp.jsx` defines the public home, login, registration and access-denied
routes, plus protected routes for the dashboard, inventory, scanner, expiry,
insights, donations, recalls, location, matching, requests, reservations,
handovers, notifications, organizations, trust, reports, analytics and admin
tools. The active dashboard is `Dashboard.jsx`; `DashboardPage.jsx` is not
routed. Handovers and the scanner are lazy-loaded.

`ProtectedRoute` checks authentication. Admin, safety, organization-review,
trust-moderation and abuse-moderation screens also check roles; backend
authorization remains authoritative. Organization analytics require an
organization owner. `AuthContext` manages the session, while
`authenticatedRequest` handles authenticated API calls, retries, offline
fallback and mutation idempotency. Authentication, scanning and document
downloads also have direct fetch paths; preserve their existing contracts.

Shared UI includes the public header, role-aware sidebar, network status and
donation safety assessment. Offline and safety messages are decision-critical
and must remain visible. Remaining design debt includes page-specific button,
form and panel styles. Avoid changing or
removing medical, privacy or eligibility information during visual cleanup.

## Design system

`src/styles/design-system.css` defines the botanical color palette, typography,
spacing, radii, surfaces, focus color and shadows as `--mc-*` tokens. Selected
tokens are also exposed to Tailwind as `mc-brand`, `mc-canvas`, `mc-surface`,
`mc-ink` and `font-mc-sans`. The system font stack does not require a font
service. Existing page styles remain in place while screens migrate.

- Use `Button` from `src/components/Button.jsx` with `primary`, `secondary`
  (default), `danger` or `ghost`. It defaults to `type="button"`; specify
  `type="submit"` for form submission. Use the same `mc-button` and
  `mc-button--*` classes on links that navigate.
- Use `mc-card`, `mc-field`, `mc-badge` with `--warning` or `--danger`,
  `mc-alert` with `--warning` or `--error`, `mc-empty`, and `mc-loading`
  for shared surfaces and states. Pair labels with inputs, and give errors
  and loading messages the appropriate `role="alert"` or `role="status"`.
- Use `mc-table-wrap` and `mc-table` for scrollable tables. Give the wrapper
  an accessible name and keyboard focus when scrolling is needed.
- `mc-dialog` styles a native `<dialog>` and its backdrop; it does not open,
  close or manage a dialog on its own. Use native modal behavior, a label,
  a visible close action and focus restoration when introducing a dialog.
- Use native selects for dropdowns and preserve visible status text rather
  than relying on color alone. Controls have visible keyboard focus and
  shared button transitions respect reduced-motion preferences.

The admin and impact dashboards demonstrate shared controls, cards and table
styles. Other screens still contain legacy styles and should migrate as their
workflows are reviewed, rather than overriding global selectors.

The first keyboard control skips to the current page's main content. Scrollable
inventory tables have named, keyboard-focusable regions. Dashboard transitions
and animations respect the reduced-motion preference.

On compact screens the sidebar remains a narrow rail; its navigation toggle
expands the labels, and Escape or following a navigation link collapses it.
The dashboard loads pending incoming requests, recent outgoing handovers and
unread notification counts independently; failures are shown per summary.
The scanner supports image upload and an optional camera preview. Camera
access requires browser permission and HTTPS (or localhost); capturing sends
the image through the existing scanner upload, and closing the preview stops
the camera. Always verify extracted medicine details against the package.
Inventory expiry dates use UTC calendar days, consistent with expiry monitoring.
Donation requests, reservations and handovers hide old results when a refresh
fails; retry to obtain the current scope before acting. Reconfirm unused sealed
stock whenever changing the inventory medicine in a donation listing.

## Production configuration

Set `VITE_API_URL` at build time only when the API is on a different origin.
Use the full API base URL ending in `/api`, for example
`https://api.medicycle.example/api`. This value is public and is embedded in
the frontend bundle; never put credentials in any `VITE_*` variable.

Publish the generated `dist` directory from an HTTPS host configured to serve
`index.html` for SPA routes. The service worker caches the app shell/static
assets after an online visit; it does not cache API responses or queue writes.
See the root [deployment runbook](../DEPLOYMENT.md) and [user guide](../USER_GUIDE.md).
