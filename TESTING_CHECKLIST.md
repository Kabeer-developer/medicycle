# MediCycle AI - Module 1 Testing Checklist

## Pre-Testing Setup

### ✅ Build Verification
- [x] Frontend builds without errors (npm run build)
- [x] Frontend passes linting (npm run lint)
- [x] Backend syntax valid (node -c app.js)
- [x] No build warnings
- [x] All 35 modules bundled successfully

### ✅ Dependencies
- [x] react-router-dom installed
- [x] All required packages available
- [x] No missing imports

### ✅ Environment Setup
- [ ] Server .env configured with MONGODB_URI
- [ ] Server .env configured with JWT_SECRET
- [ ] Frontend API proxy configured (should be automatic in dev mode)
- [ ] MongoDB Atlas connection working
- [ ] Server running on port 5000
- [ ] Frontend running on port 5173 (or configured port)

---

## Registration Tests

### Test 1: Valid Registration
**Steps:**
1. Navigate to home page (/)
2. Click "Get Started" or go to /register
3. Fill form with:
   - Email: `test@example.com`
   - Password: `password123`
   - Confirm Password: `password123`
   - First Name: `John`
   - Last Name: `Doe`
4. Click "Create Account"

**Expected Results:**
- [ ] Form submits successfully
- [ ] No validation errors
- [ ] User automatically logged in
- [ ] Redirected to /dashboard
- [ ] User's first name shown in dashboard greeting
- [ ] Header shows logged-in state with email, Dashboard, Profile, Logout

---

### Test 2: Invalid Email Format
**Steps:**
1. Go to /register
2. Fill form with:
   - Email: `invalidemail`
   - Password: `password123`
   - Confirm: `password123`
3. Click "Create Account"

**Expected Results:**
- [ ] Form validation shows error
- [ ] Email field highlights as invalid
- [ ] Form does not submit

---

### Test 3: Password Mismatch
**Steps:**
1. Go to /register
2. Fill form with:
   - Email: `test2@example.com`
   - Password: `password123`
   - Confirm Password: `password456`
3. Click "Create Account"

**Expected Results:**
- [ ] Form validation shows error: "Passwords do not match"
- [ ] Form does not submit

---

### Test 4: Duplicate Email
**Steps:**
1. Go to /register
2. Use previously registered email: `test@example.com`
3. Fill rest of form
4. Click "Create Account"

**Expected Results:**
- [ ] Error message shown: "User already exists"
- [ ] User not registered
- [ ] Stays on /register page

---

### Test 5: Missing Required Fields
**Steps:**
1. Go to /register
2. Leave fields empty
3. Click "Create Account"

**Expected Results:**
- [ ] Browser form validation triggers
- [ ] Error shown for each required field
- [ ] Form does not submit

---

## Login Tests

### Test 6: Valid Login
**Steps:**
1. Navigate to /login
2. Enter credentials:
   - Email: `test@example.com`
   - Password: `password123`
3. Click "Sign In"

**Expected Results:**
- [ ] Form submits successfully
- [ ] No errors shown
- [ ] User logged in
- [ ] Redirected to /dashboard
- [ ] Header shows logged-in state
- [ ] User data persisted in localStorage

---

### Test 7: Incorrect Password
**Steps:**
1. Go to /login
2. Enter:
   - Email: `test@example.com`
   - Password: `wrongpassword`
3. Click "Sign In"

**Expected Results:**
- [ ] Error message shown: "Invalid credentials"
- [ ] User not logged in
- [ ] Stays on /login page

---

### Test 8: Non-existent Email
**Steps:**
1. Go to /login
2. Enter:
   - Email: `nonexistent@example.com`
   - Password: `password123`
3. Click "Sign In"

**Expected Results:**
- [ ] Error message shown: "Invalid credentials"
- [ ] User not logged in
- [ ] Stays on /login page

---

### Test 9: Empty Form
**Steps:**
1. Go to /login
2. Leave form empty
3. Click "Sign In"

**Expected Results:**
- [ ] Browser form validation triggers
- [ ] Error shown for each required field
- [ ] Form does not submit

---

## Protected Routes Tests

### Test 10: Access Dashboard Without Login
**Steps:**
1. Clear browser localStorage (or open in incognito)
2. Navigate to `/dashboard`

**Expected Results:**
- [ ] ProtectedRoute checks auth
- [ ] No auth tokens found
- [ ] Redirected to /login
- [ ] Stays on /login page

---

### Test 11: Access Profile Without Login
**Steps:**
1. Clear browser localStorage
2. Navigate to `/profile`

**Expected Results:**
- [ ] ProtectedRoute checks auth
- [ ] No auth tokens found
- [ ] Redirected to /login

---

### Test 12: Access Dashboard With Valid Login
**Steps:**
1. Login successfully
2. Navigate to /dashboard
3. Close browser tab, reopen and go to /dashboard

**Expected Results:**
- [ ] Dashboard loads immediately
- [ ] User data persisted from localStorage
- [ ] No redirect to login
- [ ] User greeting shows first name

---

### Test 13: Access Profile With Valid Login
**Steps:**
1. Login successfully
2. Navigate to /profile

**Expected Results:**
- [ ] Profile page loads successfully
- [ ] All user data pre-populated:
  - First Name: `John`
  - Last Name: `Doe`
  - Phone: (if set)
- [ ] Can edit fields
- [ ] Submit buttons enabled

---

## Navigation Tests

### Test 14: Home Page Navigation (Not Logged In)
**Steps:**
1. Clear localStorage (logout if needed)
2. Go to home page (/)

**Expected Results:**
- [ ] Header shows: `[Login]` `[Sign Up]`
- [ ] Hero shows: `[Get Started]` `[Sign In]` buttons
- [ ] Clicking "Login" goes to /login
- [ ] Clicking "Sign Up" or "Get Started" goes to /register
- [ ] Logo "M" links to home page

---

### Test 15: Home Page Navigation (Logged In)
**Steps:**
1. Login successfully
2. Go to home page (/)

**Expected Results:**
- [ ] Header shows: `{user.email}` `[Dashboard]` `[Profile]` `[Logout]`
- [ ] Hero shows: `[Go to Dashboard]` button (not Get Started/Sign In)
- [ ] Logo "M" links to home page
- [ ] Dashboard button links to /dashboard
- [ ] Profile button links to /profile

---

### Test 16: Header Navigation Consistency
**Steps:**
1. Login and navigate through pages:
   - /dashboard
   - /profile
   - /login (by clicking logo)
   - /register

**Expected Results:**
- [ ] Header appears on all pages (except home has custom header)
- [ ] Header shows same buttons on each page
- [ ] All links work correctly
- [ ] Logo always links to home

---

### Test 17: Navigation Links in Forms
**Steps:**
1. Go to /login
2. Click "Register here" link

**Expected Results:**
- [ ] Navigates to /register
- [ ] Form is empty

**Steps:**
1. Go to /register
2. Click "Sign in" link

**Expected Results:**
- [ ] Navigates to /login
- [ ] Form is empty

---

## Logout Tests

### Test 18: Logout from Dashboard
**Steps:**
1. Login successfully (on /dashboard)
2. Click "Logout" button in header

**Expected Results:**
- [ ] Logout function executes
- [ ] Auth tokens cleared from localStorage
- [ ] Redirected to /login page
- [ ] Header now shows `[Login]` `[Sign Up]`
- [ ] User data cleared from memory

---

### Test 19: Logout from Profile
**Steps:**
1. Login and go to /profile
2. Click "Logout" button in header

**Expected Results:**
- [ ] User logged out
- [ ] Redirected to /login
- [ ] Tokens cleared

---

### Test 20: Logout from Any Page
**Steps:**
1. Login
2. Navigate to various pages (/dashboard, /profile, etc.)
3. Click Logout on each

**Expected Results:**
- [ ] Logout works from all pages
- [ ] Always redirects to /login
- [ ] Tokens always cleared

---

## Profile Management Tests

### Test 21: Edit Profile Information
**Steps:**
1. Login and go to /profile
2. Change First Name from "John" to "Jane"
3. Change Last Name from "Doe" to "Smith"
4. Enter phone: "1234567890"
5. Click "Save Changes"

**Expected Results:**
- [ ] Form submits successfully
- [ ] Success message shown
- [ ] API call made to PUT /api/auth/profile
- [ ] Data saved in database
- [ ] Fields retain new values after page refresh

---

### Test 22: Change Password
**Steps:**
1. Login and go to /profile
2. Enter:
   - Current Password: `password123`
   - New Password: `newpassword456`
   - Confirm: `newpassword456`
3. Click "Change Password"

**Expected Results:**
- [ ] Form submits successfully
- [ ] Success message shown: "Password changed successfully"
- [ ] API call made to POST /api/auth/change-password
- [ ] Can login with new password on next login
- [ ] Cannot login with old password

---

### Test 23: Password Change - Mismatch
**Steps:**
1. Go to /profile
2. Enter:
   - Current Password: `newpassword456`
   - New Password: `password789`
   - Confirm: `password999` (different)
3. Click "Change Password"

**Expected Results:**
- [ ] Error message shown: "New passwords do not match"
- [ ] Form does not submit
- [ ] Password not changed

---

### Test 24: Password Change - Invalid Old Password
**Steps:**
1. Go to /profile
2. Enter:
   - Current Password: `wrongpassword`
   - New Password: `password999`
   - Confirm: `password999`
3. Click "Change Password"

**Expected Results:**
- [ ] Error message shown: "Current password is incorrect"
- [ ] Password not changed
- [ ] Can still login with actual current password

---

## Session Persistence Tests

### Test 25: Page Refresh After Login
**Steps:**
1. Login successfully
2. Go to /dashboard
3. Press F5 or Ctrl+R to refresh page
4. Wait for page to reload

**Expected Results:**
- [ ] Page loads immediately (no redirect to login)
- [ ] User data maintained
- [ ] Dashboard content displays
- [ ] No loading/spinning
- [ ] User still logged in

---

### Test 26: Navigate Away and Back
**Steps:**
1. Login and go to /dashboard
2. Navigate to /register
3. Navigate back to /dashboard

**Expected Results:**
- [ ] Dashboard loads immediately
- [ ] No redirect to login
- [ ] User still authenticated

---

### Test 27: Close Browser and Reopen
**Steps:**
1. Login successfully
2. Close browser completely
3. Reopen browser
4. Go to /dashboard

**Expected Results:**
- [ ] Dashboard accessible (tokens in localStorage)
- [ ] User still authenticated
- [ ] All user data available

---

### Test 28: Clear localStorage Manually
**Steps:**
1. Login successfully
2. Open browser DevTools (F12)
3. Go to Application → Storage → Local Storage
4. Clear all entries
5. Go to /dashboard

**Expected Results:**
- [ ] ProtectedRoute detects no auth
- [ ] Redirect to /login
- [ ] Must login again to access dashboard

---

## Responsive Design Tests

### Test 29: Home Page Responsiveness
**Steps:**
1. Open home page
2. Resize browser to different widths:
   - Desktop (1024px+)
   - Tablet (760px-1024px)
   - Mobile (<760px)

**Expected Results:**
- [ ] Layout adapts at each breakpoint
- [ ] Header displays correctly at all sizes
- [ ] Hero content readable
- [ ] All buttons accessible
- [ ] No horizontal scrolling
- [ ] No overlapping text

---

### Test 30: Header Responsiveness
**Steps:**
1. Login
2. Resize browser gradually

**Expected Results:**
- [ ] At 1024px+: Full horizontal layout with labels
- [ ] At 760px-1024px: Buttons stack, labels visible
- [ ] At <760px: Minimal layout, only essentials visible
- [ ] All buttons remain clickable
- [ ] No text overflow

---

### Test 31: Form Responsiveness
**Steps:**
1. Open /login or /register
2. Resize to mobile width (<440px)

**Expected Results:**
- [ ] Form remains readable
- [ ] Input fields full width on mobile
- [ ] Buttons full width
- [ ] Error messages display clearly
- [ ] No horizontal scrolling

---

## Browser Compatibility Tests

### Test 32: Chrome/Chromium
**Steps:**
1. Open in Chrome
2. Test all major flows:
   - Register
   - Login
   - Dashboard
   - Profile
   - Logout

**Expected Results:**
- [ ] All features work
- [ ] No console errors
- [ ] No rendering issues

---

### Test 33: Firefox
**Steps:**
1. Test in Firefox
2. Test all major flows

**Expected Results:**
- [ ] All features work
- [ ] No console errors
- [ ] Styling looks correct

---

### Test 34: Safari (if available)
**Steps:**
1. Test in Safari
2. Test all major flows

**Expected Results:**
- [ ] All features work
- [ ] No rendering issues

---

## Status Display Tests

### Test 35: Status Section on Home Page
**Steps:**
1. Go to home page
2. Wait for status cards to load

**Expected Results:**
- [ ] Frontend card shows "React + Vite" and "Application is running"
- [ ] Green indicator for frontend
- [ ] Backend card shows API status:
  - If connected: "Connected" + green indicator
  - If error: Error message + red indicator
- [ ] Database card shows MongoDB status:
  - If connected: "Connected" + green indicator
  - If not connected: "Not connected" + yellow indicator

---

## Error Handling Tests

### Test 36: Network Error During Registration
**Steps:**
1. Disconnect internet or use DevTools network throttle
2. Go to /register
3. Try to register
4. Reconnect

**Expected Results:**
- [ ] Error message displayed
- [ ] User can retry after reconnecting

---

### Test 37: API Error Response
**Steps:**
1. Try to login with valid format but causes server error
2. Check error handling

**Expected Results:**
- [ ] Error message displayed to user
- [ ] No unhandled console errors
- [ ] Form remains in valid state to retry

---

## Accessibility Tests

### Test 38: Keyboard Navigation
**Steps:**
1. Use Tab key to navigate through forms
2. Use Enter to submit forms
3. Use Tab to navigate buttons in header

**Expected Results:**
- [ ] All interactive elements accessible via keyboard
- [ ] Tab order is logical
- [ ] Can submit forms with Enter
- [ ] Focus states visible

---

### Test 39: Form Labels
**Steps:**
1. Inspect form elements
2. Check for associated labels

**Expected Results:**
- [ ] All inputs have proper labels
- [ ] Labels associated with inputs (via htmlFor)
- [ ] Screen readers can read labels

---

## Final Verification

### Test 40: Complete User Journey
**Steps:**
1. Start on home page (not logged in)
2. Click "Get Started"
3. Register with new account
4. Verify on dashboard
5. Go to profile
6. Edit profile information
7. Change password
8. Logout
9. Login with new password
10. Navigate to dashboard
11. Logout again

**Expected Results:**
- [ ] All steps complete without errors
- [ ] No console errors
- [ ] All redirects work
- [ ] All data persists
- [ ] All forms submit successfully

---

## Final Checklist

- [ ] All 40 tests completed
- [ ] No critical failures
- [ ] No console errors
- [ ] No validation warnings
- [ ] Responsive on mobile, tablet, desktop
- [ ] Cross-browser compatible
- [ ] User data persists correctly
- [ ] Auth flows work end-to-end
- [ ] Error handling appropriate
- [ ] Performance acceptable

---

## Notes for Testing

**Common Issues to Watch For:**
- CORS errors if backend not running
- 404 errors if routes not registered
- Network tab shows failed requests
- Tokens not persisting (check localStorage)
- Forms not submitting (check network)
- Redirects not working (check router config)

**How to Debug:**
1. Open Browser DevTools (F12)
2. Go to Console tab to see errors
3. Go to Network tab to see API calls
4. Go to Application → Local Storage to see tokens
5. Check server console for backend errors

---

**Testing Status: Ready to Begin! ✅**

