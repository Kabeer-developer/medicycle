# MediCycle AI - Navigation Guide

## Home Page (/)
- **When Logged Out:**
  - Shows "Welcome to MediCycle AI" hero section
  - "Get Started" and "Sign In" buttons below hero
  - Top navigation: "Login" and "Register" buttons in header
  
- **When Logged In:**
  - Shows "Welcome to MediCycle AI" hero section
  - "Go to Dashboard" button below hero
  - Top navigation: Shows user email, "Dashboard", "Profile", and "Logout" buttons

---

## Header Navigation
The Header component appears on every page and shows:

### When Logged Out:
```
MediCycle AI                    [Login] [Register]
Revolutionizing medicine...
```

### When Logged In:
```
MediCycle AI                    user@example.com
Revolutionizing medicine...     [Dashboard] [Profile] [Logout]
```

**Responsive Behavior:**
- On desktop (1024px+): Full horizontal navigation
- On tablet (760px-1024px): Navigation buttons stack
- On mobile (<760px): "MediCycle AI" branding only, buttons in mobile menu

---

## Page Routes

| Path | Page | Access | Description |
|------|------|--------|-------------|
| `/` | App (Home) | Public | Landing page with hero and welcome actions |
| `/login` | Login | Public | Sign in with email & password |
| `/register` | Register | Public | Create new account |
| `/dashboard` | Dashboard | Protected | Main workspace with stats and quick actions |
| `/profile` | Profile | Protected | User settings, profile info, change password |
| `/unauthorized` | Unauthorized | Public | 403 error page when access is denied |

---

## User Flow

### New User Flow:
1. Land on Home Page (/)
2. Click "Get Started" or "Sign In"
3. Click "Register" in header or form link
4. Fill in email, password, name
5. Submit registration
6. Automatically logged in → Redirected to Dashboard
7. Can access Profile or Logout from header

### Existing User Flow:
1. Land on Home Page (/)
2. Click "Sign In"
3. Enter email & password
4. Submit login
5. Redirected to Dashboard
6. Can access Profile, Logout, or navigate back to Home

### Logout Flow:
1. Click "Logout" button in header (available on any page)
2. Auth tokens cleared from localStorage
3. Redirected to Login page
4. Can register or login again

---

## Protected Routes

Dashboard and Profile pages require authentication:
- If not logged in: Redirected to `/login`
- If logged in with valid token: Page loads normally
- If token expires: User can refresh or login again

---

## Navigation Button States

### Home Page (/)
- **Not Logged In:** 
  - Header buttons: `[Login]` `[Register]`
  - Hero buttons: `[Get Started]` `[Sign In]`
- **Logged In:**
  - Header buttons: `user@email` `[Dashboard]` `[Profile]` `[Logout]`
  - Hero button: `[Go to Dashboard]`

### Login Page (/login)
- Header buttons: `[Login]` `[Register]`
- Form link: "Register here" (redirects to /register)

### Register Page (/register)
- Header buttons: `[Login]` `[Register]`
- Form link: "Sign in" (redirects to /login)

### Dashboard Page (/dashboard)
- Header buttons: `user@email` `[Dashboard]` `[Profile]` `[Logout]`
- Shows personalized greeting: "Welcome, {FirstName}"

### Profile Page (/profile)
- Header buttons: `user@email` `[Dashboard]` `[Profile]` `[Logout]`
- Logout button also in page content
- Can edit personal info or change password

---

## Token Management

**Access Token:**
- Expires in 15 minutes
- Used for API requests
- Stored in localStorage as `accessToken`

**Refresh Token:**
- Expires in 7 days
- Used to get new access token
- Stored in localStorage as `refreshToken`

**Auto-Refresh:**
- When access token expires, app automatically refreshes it
- If refresh fails, user is logged out

---

## Example Navigation Scenarios

### Scenario 1: User Registers
```
/ (Not logged in) 
  → Click [Register]
  → /register
  → Fill form & submit
  → Logged in automatically
  → /dashboard
```

### Scenario 2: User Logs In After App Refresh
```
App loads with localStorage tokens
→ AuthContext restored
→ Redirects to / with logged-in state
→ Shows [Go to Dashboard] button
→ Click Dashboard
→ /dashboard (can access)
```

### Scenario 3: User Accesses Protected Route Without Login
```
Directly navigate to /dashboard (no token)
→ ProtectedRoute checks auth
→ Not logged in, redirect to /login
→ User logs in
→ Redirected to /dashboard
```

---

## Styling

All buttons have consistent styling:
- **Login button:** Green with white text
- **Register button:** Green border with white text
- **Dashboard button:** Blue with white text
- **Profile button:** Blue with white text
- **Logout button:** Red with white text
- **Action buttons:** Various colors (green, blue, purple)

All buttons have hover effects for better UX.

