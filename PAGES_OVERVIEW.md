# MediCycle AI - Pages Overview

## Page Mapping

### 1. Home Page (/)
**File:** [client/src/App.jsx](/client/src/App.jsx)

**Navigation Header:** Custom header in App.jsx (not using Header component)
- Shows MediCycle AI branding
- Conditional buttons based on auth state

**When Not Logged In:**
- **Top Nav:** `[Login]` `[Sign Up]`
- **Main Content:** 
  - Hero section: "Make every medicine count"
  - Buttons: `[Get Started]` `[Sign In]`
- **Status Section:** Displays API, Frontend, and Database health

**When Logged In:**
- **Top Nav:** `{user.email}` `[Dashboard]` `[Profile]` `[Logout]`
- **Main Content:**
  - Hero section: "Make every medicine count"
  - Button: `[Go to Dashboard]`
- **Status Section:** Displays system status

---

### 2. Login Page (/login)
**File:** [client/src/pages/Login.jsx](/client/src/pages/Login.jsx)

**Navigation Header:** Header component
- Shows user: Not logged in
- Top Nav: `[Login]` `[Sign Up]`

**Form Fields:**
- Email Address (required)
- Password (required)
- Submit button: `[Sign In]`

**Additional Links:**
- "Register here" link to /register

**Flow:**
- User enters credentials
- Form validates on submit
- API POST to `/api/auth/login`
- On success: Auto-login and redirect to /dashboard
- On error: Display error message

---

### 3. Register Page (/register)
**File:** [client/src/pages/Register.jsx](/client/src/pages/Register.jsx)

**Navigation Header:** Header component
- Shows user: Not logged in
- Top Nav: `[Login]` `[Sign Up]`

**Form Fields:**
- Email Address (required)
- Password (required)
- Confirm Password (required)
- First Name (optional)
- Last Name (optional)
- Submit button: `[Create Account]`

**Additional Links:**
- "Sign in" link to /login

**Flow:**
- User fills registration form
- Form validates:
  - Valid email format
  - Password matches confirm password
  - Password minimum 6 characters
- API POST to `/api/auth/register`
- On success: Auto-login and redirect to /dashboard
- On error: Display error message

---

### 4. Dashboard Page (/dashboard)
**File:** [client/src/pages/Dashboard.jsx](/client/src/pages/Dashboard.jsx)

**Navigation Header:** Header component
- Shows user: `{user.email}`
- Top Nav: `[Dashboard]` `[Profile]` `[Logout]`

**Content:**
- Personalized greeting: "Welcome, {user.firstName}"
- Statistics Cards (4):
  - Total Medicines (placeholder)
  - Expiring Soon (placeholder)
  - Expired (placeholder)
  - Available for Donation (placeholder)
- Recent Activity Section (empty placeholder)
- Quick Actions Section:
  - `[Add Medicine]` button
  - `[Create Donation]` button
  - `[Browse Donations]` button

**Features:**
- Protected route (requires authentication)
- Displays user's first name from profile
- Responsive grid layout

**Protected By:** ProtectedRoute component in MainApp

---

### 5. Profile Page (/profile)
**File:** [client/src/pages/Profile.jsx](/client/src/pages/Profile.jsx)

**Navigation Header:** Header component
- Shows user: `{user.email}`
- Top Nav: `[Dashboard]` `[Profile]` `[Logout]`

**Sections:**

#### Personal Information
- First Name (editable text input)
- Last Name (editable text input)
- Phone Number (editable tel input)
- Save button: `[Save Changes]`

#### Change Password
- Current Password (required)
- New Password (required, min 6 chars)
- Confirm New Password (required)
- Submit button: `[Change Password]`

**Features:**
- Form validation (passwords must match)
- Pre-populated with current user data
- Success/Error message display
- Loading states on submit
- Logout button in top right corner

**Protected By:** ProtectedRoute component in MainApp

**API Calls:**
- PUT `/api/auth/profile` - Update personal info
- POST `/api/auth/change-password` - Change password

---

### 6. Unauthorized Page (/unauthorized)
**File:** [client/src/pages/Unauthorized.jsx](/client/src/pages/Unauthorized.jsx)

**Navigation Header:** Header component
- Shows user: Based on auth state
- Top Nav: Conditional buttons

**Content:**
- Error Code: "403"
- Error Title: "Access Denied"
- Error Message: "You do not have permission to access this resource."
- Action Button: `[Return to Dashboard]` → Redirects to /dashboard

**Purpose:**
- Shown when user lacks required role/permission
- Displays 403 error page

---

## Header Component Details

**File:** [client/src/components/Header.jsx](/client/src/components/Header.jsx)

**Features:**
- Reusable on all pages except home
- Responsive design with breakpoints
- Dynamic button rendering based on auth state

**Structure:**
```
┌─────────────────────────────────────────────────┐
│ MediCycle AI          Medicine care, made... │
│                       [Nav Buttons]           │
└─────────────────────────────────────────────────┘
```

**Responsive Behavior:**
- **Desktop (1024px+):** Full horizontal layout
- **Tablet (760px-1024px):** Labels hidden, buttons stack
- **Mobile (<760px):** Minimal view

**Logo:**
- Clickable link to home (/)
- Shows "M" mark and brand name

**Navigation Items:**
- **When Not Logged In:**
  - `[Login]` → Links to /login
  - `[Sign Up]` → Links to /register

- **When Logged In:**
  - User email display
  - `[Dashboard]` → Links to /dashboard
  - `[Profile]` → Links to /profile
  - `[Logout]` → Calls logout function

---

## Router Configuration

**File:** [client/src/MainApp.jsx](/client/src/MainApp.jsx)

**Routes Setup:**
```
<BrowserRouter>
  <AuthProvider>
    <Routes>
      <Route path="/" element={<App />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route 
        path="/dashboard" 
        element={<ProtectedRoute><Dashboard /></ProtectedRoute>}
      />
      <Route 
        path="/profile" 
        element={<ProtectedRoute><Profile /></ProtectedRoute>}
      />
      <Route path="/unauthorized" element={<Unauthorized />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  </AuthProvider>
</BrowserRouter>
```

---

## Styling

**File:** [client/src/App.css](/client/src/App.css)

**Key CSS Classes:**
- `.app-shell` - Main container wrapper
- `.topbar` - Navigation header
- `.brand` - Logo and branding
- `.topbar-nav` - Navigation items container
- `.nav-link` - Regular navigation link
- `.nav-button` - Styled button in nav
- `.logout-button` - Red logout button
- `.register-button` - Green register/signup button
- `.user-email` - User email display

**Responsive Breakpoints:**
- `1024px` - Desktop/tablet switch
- `760px` - Tablet/mobile switch
- `440px` - Small mobile

---

## Authentication Flow

### Login Flow
```
User enters email/password
  ↓
Submit form → POST /api/auth/login
  ↓
Backend validates credentials
  ↓
Backend returns accessToken, refreshToken, user object
  ↓
AuthContext stores tokens in localStorage
  ↓
App checks auth state
  ↓
Redirect to /dashboard
  ↓
Dashboard accessible with user data
```

### Register Flow
```
User fills registration form
  ↓
Submit form → POST /api/auth/register
  ↓
Backend validates input
  ↓
Backend creates user, returns tokens
  ↓
AuthContext stores tokens in localStorage
  ↓
Auto-login and redirect to /dashboard
```

### Protected Route Flow
```
User navigates to /dashboard
  ↓
ProtectedRoute component checks auth
  ↓
If not logged in:
  → Redirect to /login
  
If logged in:
  → Display Dashboard component
```

### Logout Flow
```
User clicks [Logout] button
  ↓
AuthContext.logout() called
  ↓
Tokens cleared from localStorage
  ↓
Redux/state reset
  ↓
Redirect to /login
  ↓
Next navigation shows login/register buttons
```

---

## Summary Table

| Page | Route | Auth Required | Header | Main Feature |
|------|-------|---------------|--------|--------------|
| Home | / | No | Custom | Hero + Status |
| Login | /login | No | Header | Login Form |
| Register | /register | No | Header | Registration Form |
| Dashboard | /dashboard | Yes | Header | Stats + Quick Actions |
| Profile | /profile | Yes | Header | User Settings |
| Unauthorized | /unauthorized | No | Header | 403 Error |

---

**All pages are built, tested, and ready for manual testing!** ✅

