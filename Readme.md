# MediCycle AI

**AI-Powered Medicine Expiry Management & Donation Platform**

## 1. About the Project

MediCycle AI is a full-stack web application designed to reduce medicine wastage by helping users manage their medicine inventory, track expiry dates, and donate eligible unused medicines.

The platform uses AI to assist with medicine identification, inventory insights, and intelligent donor-recipient matching. It also provides medicine safety checks, recall monitoring, secure donation handovers, and impact analytics.

The main objective is to create a centralized platform that connects medicine donors, recipients, NGOs, and pharmacies while encouraging safe and responsible medicine redistribution.

---

## 2. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React.js + Vite |
| Styling | Tailwind CSS |
| Backend | Node.js + Express.js |
| Language | JavaScript |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| AI | Google Gemini API |
| Image Storage | Cloudinary |
| Authentication | JWT |
| Password Security | bcrypt |
| API Testing | Postman |
| Version Control | Git + GitHub |

### Development Principles

- Prefer free-tier services and open-source technologies.
- Avoid paid APIs and subscriptions initially.
- Keep API keys and secrets on the backend.
- Use modular and reusable code.
- Maintain separate frontend and backend folders.
- Test every module before proceeding.
- Add new technologies only when genuinely required.

### Local Development Setup

The project is split into `client` (React + Vite) and `server` (Express + MongoDB).
The Vite development server proxies `/api` requests to the backend on port `5000`.

1. Install dependencies from `client` and `server` with `npm install`.
2. In `server`, copy `example.env` to `.env` and set `MONGODB_URI` and a private
   `JWT_SECRET`. The server loads this file from its own directory. Keep `.env`
   local; never commit credentials.
3. Start the API with `npm run dev` from `server`.
4. Start the frontend with `npm run dev` from `client`.
5. Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
6. Check `http://localhost:5000/api/health` for API status and
   `http://localhost:5000/api/health/ready` for API and database readiness.

The health endpoint remains available if MongoDB is disconnected; readiness
returns HTTP 503 until MongoDB connects. The client root route (`/`) is the
public MediCycle homepage; signed-in users can open their dashboard from there.
`server/env.txt` is a local reference, not a dotenv file; use `server/example.env`
as the safe configuration template.

## Project documentation

- [Deployment runbook](./DEPLOYMENT.md)
- [API reference](./API.md)
- [User guide](./USER_GUIDE.md)
- [Frontend development and verification](./client/README.md)

---

## 3. Project Goals

1. Reduce medicine wastage through expiry tracking.
2. Help users maintain a digital medicine inventory.
3. Simplify medicine information extraction using OCR and AI.
4. Connect donors with people and organizations needing eligible medicines.
5. Prevent unsafe or ineligible medicine donations.
6. Provide intelligent recommendations and location-based discovery.
7. Ensure secure and transparent donation transactions.
8. Measure the social, environmental, and economic impact of medicine donations.

---

# 4. Development Modules

## Module 0: Project Setup & Architecture

### Goal
Establish the complete development environment and create a clean full-stack project structure.

### Features to Implement
1. Create GitHub repository.
2. Initialize React + Vite frontend.
3. Configure Tailwind CSS.
4. Initialize Node.js + Express backend.
5. Configure MongoDB Atlas.
6. Connect frontend and backend.
7. Configure environment variables.
8. Create reusable folder structures.
9. Configure centralized API handling.
10. Set up global error handling.
11. Create basic application layout.
12. Configure Git and `.gitignore`.

### Features to Test
- Frontend starts successfully.
- Backend starts successfully.
- MongoDB connection works.
- Frontend can communicate with backend.
- Environment variables load correctly.
- API health-check endpoint returns success.
- Git repository is initialized correctly.

---

## Module 1: Authentication & User Management

### Goal
Implement secure user registration, login, and account management.

### Features to Implement
1. User registration.
2. User login.
3. User logout.
4. JWT authentication.
5. Access token and refresh token management.
6. Secure password hashing.
7. User profile management.
8. Edit profile.
9. Change password.
10. Role-based access control.
11. Protected frontend routes.
12. Protected backend APIs.
13. Session management.
14. Account suspension and deactivation.

### User Roles
- USER
- ADMIN
- SUPERADMIN

### Features to Test
- Create a new account.
- Register with an existing email.
- Login with valid credentials.
- Login with incorrect credentials.
- Logout successfully.
- Access a protected page without logging in.
- Access a protected API without a valid token.
- Refresh an expired access token.
- Update profile information.
- Change password.
- Verify old password no longer works.
- Verify role-based access.
- Test suspended account login.

---

## Module 2: Dashboard & Main Navigation

### Goal
Create a personalized dashboard that provides an overview of the user's medicines, donations, and activities.

### Features to Implement
1. Dashboard layout.
2. Navigation sidebar.
3. User profile menu.
4. Medicine statistics.
5. Expiring medicine summary.
6. Expired medicine summary.
7. Active donation count.
8. Pending request count.
9. Recent activities.
10. Quick action buttons.
11. Notification summary.
12. Responsive design.

### Features to Test
- Dashboard loads after login.
- Statistics display correctly.
- Dashboard changes according to user data.
- Navigation links work.
- Unauthorized users cannot access the dashboard.
- Responsive layout works on desktop, tablet, and mobile.
- Empty dashboard displays appropriate messages.

---

## Module 3: Medicine Inventory Management

### Goal
Allow users to maintain and manage their personal medicine inventory.

### Features to Implement
1. Add medicine manually.
2. Medicine name.
3. Generic/active ingredient.
4. Strength.
5. Medicine form.
6. Manufacturer.
7. Batch number.
8. Quantity.
9. Expiry date.
10. Packaging condition.
11. Medicine image.
12. Edit medicine.
13. Delete medicine.
14. Update quantity.
15. Search medicines.
16. Filter medicines.
17. Sort medicines.
18. Medicine detail page.
19. Inventory statistics.

### Features to Test
- Add a medicine.
- Add a medicine with missing required fields.
- Edit medicine information.
- Delete a medicine.
- Update quantity.
- Search by medicine name.
- Filter by expiry status.
- Sort by expiry date.
- Prevent negative quantities.
- Prevent invalid expiry dates.
- Verify users cannot access another user's inventory.
- Verify inventory statistics update correctly.

---

## Module 4: AI Medicine Scanner & OCR

### Goal
Allow users to upload or capture medicine images and automatically extract medicine information.

### Features to Implement
1. Upload medicine image.
2. Capture image using device camera where supported.
3. Store images using Cloudinary.
4. Extract text using OCR.
5. Identify medicine name.
6. Extract expiry date.
7. Extract batch number where available.
8. Extract manufacturer where available.
9. Gemini-assisted information extraction.
10. Confidence and uncertainty handling.
11. Manual correction of extracted details.
12. User confirmation before saving.
13. Scanner history.

### Features to Test
- Upload a valid medicine image.
- Upload a blurry image.
- Upload an unsupported image format.
- Extract medicine name.
- Extract expiry date.
- Handle missing expiry information.
- Handle incorrect OCR results.
- Correct extracted information manually.
- Save extracted information to inventory.
- Test Gemini API failure.
- Verify Cloudinary image upload.
- Verify image deletion when required.

---

## Module 5: Smart Expiry Management

### Goal
Automatically monitor medicine expiry dates and help users take action before medicines expire.

### Features to Implement
1. Automatic expiry calculation.
2. Safe medicine classification.
3. Expiring-soon classification.
4. 30-day reminder.
5. 15-day reminder.
6. 7-day reminder.
7. Expired medicine classification.
8. Expiry dashboard.
9. Expiry sorting and filtering.
10. Background expiry monitoring.
11. Expiry-based recommendations.
12. Scheduled reminder generation.

### Features to Test
- Add a medicine expiring in 30 days.
- Add a medicine expiring in 15 days.
- Add a medicine expiring in 7 days.
- Add an already expired medicine.
- Verify correct expiry classification.
- Verify reminder generation.
- Verify duplicate reminders are prevented.
- Verify expiry status updates when the date changes.

---

## Module 6: AI Inventory Insights

### Goal
Use Gemini AI to provide useful insights about medicine inventory and expiry risks.

### Features to Implement
1. Inventory analysis.
2. Expiry risk identification.
3. Priority medicine identification.
4. Action recommendations.
5. Inventory summary.
6. Explainable AI recommendations.
7. AI response validation.
8. Deterministic fallback when AI is unavailable.

### Features to Test
- Generate inventory insights.
- Analyze medicines approaching expiry.
- Verify recommendations use actual inventory data.
- Handle empty inventory.
- Handle Gemini API failure.
- Handle invalid AI responses.
- Ensure AI cannot modify inventory without user confirmation.

---

## Module 7: Donation Marketplace

### Goal
Allow users to list eligible unused medicines and discover available donations.

### Features to Implement
1. Create donation listing.
2. Select medicine from inventory.
3. Specify donation quantity.
4. Add donation description.
5. View donation listings.
6. Edit donation listing.
7. Cancel donation listing.
8. Browse available medicines.
9. Search donations.
10. Filter donations.
11. Sort donations.
12. View donor information.
13. View medicine information.
14. Track donation status.

### Features to Test
- Create a donation listing.
- Create a listing with invalid quantity.
- Browse available donations.
- Search for medicines.
- Filter donation listings.
- Edit a listing.
- Cancel a listing.
- Prevent donations exceeding available inventory.
- Prevent unauthorized listing modifications.
- Verify donation status updates.

---

## Module 8: Medicine Safety & Eligibility Engine

### Goal
Ensure that only medicines satisfying configured donation safety requirements can proceed through the donation process.

### Features to Implement
1. Expiry validation.
2. Medicine recall validation.
3. Restricted medicine checks.
4. Packaging condition checks.
5. Quantity validation.
6. Missing information detection.
7. Data quality validation.
8. Donation eligibility calculation.
9. Review-required status.
10. Safety reasons and warnings.
11. Centralized safety engine.
12. Safety revalidation at every critical transaction stage.

### Features to Test
- Attempt to donate expired medicine.
- Attempt to donate recalled medicine.
- Attempt to donate restricted medicine.
- Attempt to donate damaged or opened packaging.
- Attempt donation with missing information.
- Verify ineligible medicines are blocked.
- Verify review-required medicines are flagged.
- Verify safety checks cannot be bypassed through frontend changes.
- Verify safety is rechecked during requests and handovers.

---

## Module 9: Medicine Recall Intelligence

### Goal
Identify recalled medicines and prevent their distribution through the platform.

### Features to Implement
1. Recall record management.
2. Medicine recall search.
3. Batch-specific recall matching.
4. Recall severity.
5. Recall source information.
6. Recall status.
7. Affected listing identification.
8. Listing restrictions.
9. Pending request safety checks.
10. Recall notifications.
11. Recall audit history.

### Features to Test
- Create a recall record.
- Search for a recalled medicine.
- Match a medicine batch with a recall.
- Verify unaffected batches are not incorrectly flagged.
- Block affected donation listings.
- Recheck pending requests.
- Verify recall notifications.
- Verify recall history.

---

## Module 10: Location-Based Discovery

### Goal
Help recipients discover nearby eligible medicine donations.

### Features to Implement
1. Location permission handling.
2. User location access.
3. Approximate location storage.
4. Nearby donation discovery.
5. Distance calculation.
6. Location-based filtering.
7. Location-based sorting.
8. Location privacy controls.
9. Location unavailable handling.

### Features to Test
- Allow location access.
- Deny location access.
- Discover nearby donations.
- Verify distance calculations.
- Test unavailable location.
- Test invalid location data.
- Verify exact user coordinates are not exposed unnecessarily.

---

## Module 11: AI Matching & Recommendations

### Goal
Intelligently rank eligible medicine donations according to recipient requirements and relevant matching factors.

### Features to Implement
1. Donor-recipient matching.
2. Medicine information matching.
3. Strength and dosage-form matching.
4. Quantity matching.
5. Expiry urgency.
6. Approximate distance.
7. Organization verification status.
8. Trust signals.
9. Match ranking.
10. Explainable match reasons.
11. Personalized recommendations.
12. Gemini-assisted natural-language search where appropriate.
13. Deterministic matching fallback.

### Features to Test
- Search for a medicine.
- Generate matching donation results.
- Verify matching factors.
- Verify unsafe medicines are excluded.
- Verify expired medicines are excluded.
- Verify match explanations.
- Test no-match scenarios.
- Test Gemini failure.
- Ensure the system does not claim medical equivalence or recommend medicine substitution.

---

## Module 12: Medicine Request Management

### Goal
Allow recipients to request available medicines from donors.

### Features to Implement
1. Submit medicine request.
2. Specify requested quantity.
3. Add request details.
4. View incoming requests.
5. View outgoing requests.
6. Donor approval.
7. Donor rejection.
8. Recipient cancellation.
9. Request status tracking.
10. Request history.
11. Request notifications.

### Features to Test
- Submit a request.
- Request unavailable medicine.
- Request excessive quantity.
- Approve a request.
- Reject a request.
- Cancel a request.
- Prevent duplicate requests.
- Verify request ownership.
- Verify status transitions.

---

## Module 13: Reservation Management

### Goal
Reserve available medicine inventory after a donor approves a request.

### Features to Implement
1. Reservation creation.
2. Reserved quantity tracking.
3. Inventory availability updates.
4. Reservation status.
5. Reservation cancellation.
6. Reservation expiry.
7. Concurrent request handling.
8. Atomic inventory updates.
9. Safety revalidation.

### Features to Test
- Create a reservation.
- Reserve available quantity.
- Attempt to reserve unavailable quantity.
- Cancel a reservation.
- Verify inventory updates.
- Attempt concurrent reservations.
- Prevent double reservation.
- Verify expired/recalled medicine cannot remain eligible.

---

## Module 14: Secure QR-Based Donation Handover

### Goal
Provide a secure and traceable method for completing physical medicine donations.

### Features to Implement
1. Initiate handover.
2. Generate secure QR code.
3. Short-lived QR token.
4. Recipient QR scanner.
5. Backend QR verification.
6. Transaction binding.
7. Participant verification.
8. Donor confirmation where required.
9. Recipient receipt confirmation.
10. Donation completion.
11. Handover history.
12. Handover timeline.
13. QR replay protection.

### Features to Test
- Generate QR code.
- Scan valid QR code.
- Scan expired QR code.
- Scan invalid QR code.
- Scan QR for the wrong transaction.
- Attempt QR reuse.
- Verify only authorized participants can complete handover.
- Verify donation completion updates inventory and request status.
- Verify duplicate completion is prevented.

---

## Module 15: Notifications & Alerts

### Goal
Notify users about important medicine, donation, request, and account activities.

### Features to Implement
1. In-app notification center.
2. Expiry notifications.
3. Donation notifications.
4. Request notifications.
5. Approval/rejection notifications.
6. Reservation notifications.
7. Handover notifications.
8. Recall notifications.
9. Organization notifications.
10. Read/unread status.
11. Notification history.
12. Notification preferences.
13. Email notifications if a suitable free service is available.

### Features to Test
- Generate expiry notification.
- Generate donation notification.
- Generate request notification.
- Mark notification as read.
- Verify unread count.
- Prevent duplicate notifications.
- Handle notification failures.
- Verify users only see their own notifications.

---

## Module 16: Organization Management

### Goal
Allow NGOs, pharmacies, and other eligible organizations to participate in the donation ecosystem.

### Features to Implement
1. Organization registration.
2. Organization profile.
3. Organization type.
4. NGO registration.
5. Pharmacy registration.
6. Charity registration.
7. Community organization registration.
8. Document submission.
9. Verification status.
10. Admin verification.
11. Verified organization badge.
12. Organization dashboard.
13. Organization donations.
14. Organization requests.
15. Organization inventory.
16. Organization settings.
17. Organization suspension.

### Features to Test
- Register an organization.
- Submit verification documents.
- View verification status.
- Approve an organization as admin.
- Reject an organization.
- Verify organization badge.
- Test organization permissions.
- Suspend an organization.
- Prevent unverified organizations from restricted activities.

---

## Module 17: Trust & Reputation System

### Goal
Build transparency and accountability between donors, recipients, and organizations.

### Features to Implement
1. User trust profile.
2. Organization trust profile.
3. Completed transaction count.
4. Trust score or reliability indicators.
5. Trust badges.
6. Review submission.
7. Review eligibility.
8. Transaction-bound reviews.
9. Review moderation.
10. Review history.
11. Review privacy protection.

### Trust Badges
- Verified Organization.
- Experienced Donor.
- Consistent Recipient.
- Perfect Completion.
- Highly Responsive.
- Safety Compliant.

### Features to Test
- View trust profile.
- View trust badges.
- Submit review after completed handover.
- Prevent reviews for incomplete transactions.
- Prevent duplicate reviews.
- Verify badge eligibility.
- Moderate a review.
- Verify trust updates after eligible activity.

---

## Module 18: Abuse Prevention & Moderation

### Goal
Detect suspicious activity and provide administrative tools to maintain platform integrity.

### Features to Implement
1. Report user.
2. Report donation listing.
3. Report review.
4. Suspicious activity detection.
5. Trust events.
6. User report queue.
7. Admin investigation.
8. Report resolution.
9. User flagging.
10. User unflagging.
11. Account suspension.
12. Account deactivation.
13. Review moderation.
14. Audit history.

### Features to Test
- Report a user.
- Report a listing.
- Report a review.
- View reports as admin.
- Resolve a report.
- Dismiss a report.
- Flag a user.
- Suspend a user.
- Prevent unauthorized moderation.
- Verify moderation actions are audited.

---

## Module 19: Impact & Analytics Dashboard

### Goal
Measure the platform's contribution to reducing medicine wastage and improving donation accessibility.

### Features to Implement
1. Personal impact dashboard.
2. Total completed donations.
3. Medicine quantity donated.
4. Monthly donation trends.
5. Yearly donation trends.
6. Organization impact.
7. Platform impact.
8. Supply and demand analytics.
9. Environmental impact estimates.
10. Economic impact estimates.
11. Impact methodology.
12. Factual versus estimated metrics.
13. Privacy-safe aggregated analytics.

### Features to Test
- Display personal impact.
- Display organization impact.
- Display platform impact.
- Verify only completed donations count.
- Verify quantities are calculated correctly.
- Verify estimates use documented factors.
- Verify incomplete transactions are excluded.
- Test empty analytics.
- Verify users cannot access restricted analytics.

---

## Module 20: Admin Dashboard & Platform Management

### Goal
Provide administrators with centralized control over platform operations.

### Features to Implement
1. Admin dashboard.
2. Platform statistics.
3. User management.
4. Organization verification.
5. Donation monitoring.
6. Request monitoring.
7. Safety review queue.
8. Recall management.
9. Trust event monitoring.
10. Abuse report management.
11. Review moderation.
12. Inventory and expiry analytics.
13. Supply/demand analytics.
14. System health information.
15. Background job monitoring.
16. Audit log explorer.
17. Role-based admin access.

### Features to Test
- Access admin dashboard as admin.
- Attempt access as normal user.
- View platform statistics.
- Approve organization.
- Reject organization.
- Suspend user.
- Review safety flags.
- Manage recall records.
- Resolve reports.
- View audit logs.
- Verify all admin actions are authorized and audited.

---

## Module 21: Advanced Security & Audit

### Goal
Strengthen platform security and protect user data and transactions.

### Features to Implement
1. JWT security.
2. Refresh token rotation or secure refresh handling.
3. Session revocation.
4. Password-change session invalidation.
5. Login rate limiting.
6. Account lockout.
7. Input validation.
8. NoSQL injection protection.
9. IDOR protection.
10. Role and ownership checks.
11. QR replay protection.
12. Secure file upload validation.
13. Sensitive-data redaction.
14. Immutable audit records.
15. Security event monitoring.

### Features to Test
- Invalid token access.
- Expired token access.
- Session revocation.
- Repeated failed login attempts.
- Rate limiting.
- Malicious input attempts.
- IDOR attempts.
- Unauthorized admin API access.
- QR replay attempts.
- Invalid file uploads.
- Verify secrets are not exposed.
- Verify audit records cannot be modified through normal APIs.

---

## Module 22: Offline Support & Reliability

### Goal
Improve the web application's reliability during unstable network conditions.

### Features to Implement
1. Network status detection.
2. Offline indicator.
3. Cached read-only data.
4. Stale data indicators.
5. Pending operation handling where safe.
6. Retry mechanism.
7. Exponential backoff.
8. Idempotency keys.
9. Duplicate operation prevention.
10. Sync status.
11. Conflict handling.
12. Recovery after reconnection.

### Features to Test
- Open the application offline.
- View cached data.
- Verify stale data indicators.
- Reconnect to the internet.
- Verify data refresh.
- Test failed API requests.
- Test duplicate retries.
- Verify duplicate transactions are prevented.
- Verify safety-critical operations require live backend validation.

---

## Module 23: Testing, QA & Performance

### Goal
Validate the complete application before deployment.

### Features to Implement
1. Unit tests.
2. Backend integration tests.
3. API tests.
4. Frontend component tests.
5. Authentication tests.
6. Security tests.
7. Database tests.
8. Donation workflow tests.
9. QR handover tests.
10. AI integration tests.
11. End-to-end tests.
12. Regression tests.
13. Performance tests.
14. Error handling validation.
15. Test documentation.

### Features to Test
- Complete registration-to-login workflow.
- Complete medicine inventory workflow.
- Complete OCR workflow.
- Complete expiry reminder workflow.
- Complete donation workflow.
- Complete request and approval workflow.
- Complete QR handover workflow.
- Complete organization workflow.
- Complete admin workflow.
- Expired/recalled medicine blocking.
- Security and authorization.
- Concurrent reservation handling.
- API performance.
- Responsive UI.
- Regression across all modules.

### QA commands

From the repository root, run the backend integration and regression suite:

```powershell
Set-Location server
npm test
```

Run client component/API tests, lint, and the production build:

```powershell
Set-Location client
npm test
npm run lint
npm run build
```

The backend suite exercises authentication, database-backed donation and handover workflows, authorization, safety constraints, and concurrent reservations. Its health API performance check measures 25 concurrent requests and enforces a 1.5-second p95 latency and 4 KiB response-size budget. Client tests cover the offline network-status component and API retry/cache behavior.

---

## Module 24: Production Deployment & Documentation

### Goal
Prepare the application for a stable deployment and final release.

### Features to Implement
1. Production environment configuration.
2. Production frontend build.
3. Backend deployment.
4. MongoDB Atlas production configuration.
5. Cloudinary configuration.
6. Gemini API configuration.
7. CORS configuration.
8. Environment variable management.
9. Production error handling.
10. Logging and health checks.
11. Database indexes.
12. Deployment documentation.
13. Application README.
14. API documentation.
15. User guide.
16. Final project documentation.

### Features to Test
- Production frontend loads.
- Production backend responds.
- MongoDB connection works.
- Authentication works in production.
- API communication works.
- Image uploads work.
- Gemini integration works.
- CORS is correctly configured.
- Secrets are not exposed in frontend builds.
- Application works on desktop and mobile browsers.
- Production smoke tests pass.

Production configuration is validated at API startup. Configure the required
server secrets in the hosting provider, build the frontend with its public
`VITE_API_URL` if the API is on another origin, and follow the
[deployment runbook](./DEPLOYMENT.md). No live hosting provider or production
credentials are configured in this repository.

---

# 5. Final Project Workflow

The main donation workflow should be:

1. User creates an account and logs in.
2. User scans or manually adds a medicine.
3. OCR and AI assist with medicine information extraction.
4. User confirms the extracted details.
5. Medicine is saved to inventory.
6. Expiry monitoring tracks the medicine.
7. User creates an eligible donation listing.
8. Recipient discovers the listing.
9. Matching engine ranks relevant listings.
10. Recipient submits a request.
11. Donor approves the request.
12. System reserves the medicine quantity.
13. Donor generates a secure QR code.
14. Recipient scans the QR code.
15. Backend verifies the handover.
16. Recipient confirms receipt.
17. Donation is marked completed.
18. Notifications are generated.
19. Trust and impact information is updated.

### Safety Workflow

At every important stage:

**Medicine Information → Safety Validation → Eligibility Decision → Allowed / Blocked / Review Required**

Expired, recalled, restricted, or otherwise ineligible medicines must not proceed through the donation workflow.

---

# 6. Final Development Rules

1. Complete Module 0 before starting Module 1.
2. Implement one module at a time.
3. Follow the planned architecture.
4. Do not create duplicate components, functions, or API endpoints.
5. Validate all backend inputs.
6. Never expose API secrets in frontend code.
7. Do not trust frontend authorization or safety checks.
8. Keep AI responses validated and explainable.
9. Do not allow AI to override medicine safety rules.
10. Write tests for every important feature.
11. Fix existing issues before adding new modules.
12. Maintain Git commits after completed milestones.
13. Update this README when modules are completed.
14. Use free-tier services wherever practical.
15. Do not introduce paid services without reviewing alternatives.

---

**Project Name:** MediCycle AI

**Architecture:** Full-Stack MERN Web Application

**Development Approach:** Modular, Test-Driven, AI-Assisted Development

**Primary Objective:** Reduce medicine wastage through intelligent expiry management and safe medicine donation.