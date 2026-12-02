# MediCycle AI - Quick Reference Guide

## 🚀 Quick Start

### Start the Application

**Terminal 1 - Backend:**
```bash
cd server
npm install  # only if needed
npm start    # starts on port 5000
```

**Terminal 2 - Frontend:**
```bash
cd client
npm install  # only if needed
npm run dev  # starts on port 5173
```

**Access Application:**
- Home: http://localhost:5173/
- API: http://localhost:5000/api

---

## 🔐 Authentication

### Account Creation
```
1. Go to http://localhost:5173/register
2. Enter email: user@example.com
3. Enter password: (minimum 6 characters)
4. Enter name: First Name, Last Name
5. Click "Create Account"
6. Auto-logged in → Redirected to Dashboard
```

### Login
```
1. Go to http://localhost:5173/login
2. Enter registered email
3. Enter password
4. Click "Sign In"
5. Redirected to Dashboard
```

### Logout
```
1. Click [Logout] in header on any page
2. Tokens cleared
3. Redirected to Login page
```

---

## 📄 All Pages

| URL | Page | Auth | Navigation |
|-----|------|------|-----------|
| / | Home | No | Custom header |
| /login | Login Form | No | Header |
| /register | Registration | No | Header |
| /dashboard | Dashboard | Yes | Header |
| /profile | Profile Settings | Yes | Header |
| /unauthorized | 403 Error | No | Header |

---

## 🔘 Navigation Buttons

### When NOT Logged In
```
Header:  [Login]  [Sign Up]
Home:    [Get Started]  [Sign In]
```

### When Logged In
```
Header:  user@email.com  [Dashboard]  [Profile]  [Logout]
Home:    [Go to Dashboard]
```

---

## 📱 Responsive Breakpoints

| Size | Width | View |
|------|-------|------|
| Desktop | 1024px+ | Full horizontal |
| Tablet | 760-1024px | Stacked buttons |
| Mobile | <760px | Minimal layout |

---

## 🗂️ File Structure

```
medicycle/
├── client/
│   └── src/
│       ├── contexts/
│       │   ├── AuthContext.jsx      ← State management
│       │   └── authUtils.js         ← Helpers
│       ├── components/
│       │   ├── Header.jsx           ← Navigation header
│       │   └── ProtectedRoute.jsx   ← Route guards
│       ├── pages/
│       │   ├── App.jsx              ← Home page
│       │   ├── Login.jsx
│       │   ├── Register.jsx
│       │   ├── Dashboard.jsx
│       │   ├── Profile.jsx
│       │   └── Unauthorized.jsx
│       ├── MainApp.jsx              ← Router config
│       └── App.css                  ← Styles
├── server/
│   ├── models/User.js              ← Database schema
│   ├── services/userService.js     ← Business logic
│   ├── routes/authRoutes.js        ← API endpoints
│   ├── middleware/authMiddleware.js ← Auth checks
│   ├── utils/jwtUtils.js           ← Token utils
│   └── app.js                      ← Server setup
└── [DOCUMENTATION FILES]
```

---

## 🔑 API Endpoints

### Authentication

**Register**
```
POST /api/auth/register
Body: { email, password, firstName, lastName }
Returns: { accessToken, refreshToken, user }
```

**Login**
```
POST /api/auth/login
Body: { email, password }
Returns: { accessToken, refreshToken, user }
```

**Refresh Token**
```
POST /api/auth/refresh
Body: { refreshToken }
Returns: { accessToken }
```

**Get Profile**
```
GET /api/auth/profile
Headers: Authorization: Bearer <accessToken>
Returns: { user }
```

**Update Profile**
```
PUT /api/auth/profile
Headers: Authorization: Bearer <accessToken>
Body: { firstName, lastName, phone }
Returns: { success, message }
```

**Change Password**
```
POST /api/auth/change-password
Headers: Authorization: Bearer <accessToken>
Body: { oldPassword, newPassword }
Returns: { success, message }
```

---

## 🛠️ Common Tasks

### Clear User Data
```javascript
// In browser console:
localStorage.clear()
// Then refresh page
```

### Check Stored Tokens
```javascript
// In browser console:
localStorage.getItem('accessToken')
localStorage.getItem('refreshToken')
localStorage.getItem('user')
```

### View API Calls
1. Open DevTools (F12)
2. Go to Network tab
3. Perform actions (login, register, etc.)
4. See all API calls and responses

### Check Console Errors
1. Open DevTools (F12)
2. Go to Console tab
3. Look for red error messages
4. Check Network tab for failed requests

---

## 📋 Test Scenarios

### Quick Test 1 - Register & Login
```
1. Go to /register
2. Fill form and submit
3. See dashboard
4. Click Logout
5. Verify on login page
```

### Quick Test 2 - Login & Profile
```
1. Go to /login
2. Login with credentials
3. Click Profile
4. Edit first name
5. Click Save
6. Verify changes persisted
```

### Quick Test 3 - Protected Routes
```
1. Clear localStorage: localStorage.clear()
2. Try to access /dashboard
3. Should redirect to /login
4. Login and access /dashboard
5. Should work
```

### Quick Test 4 - Responsive Design
```
1. Open any page
2. Press F12 to open DevTools
3. Click device toolbar icon
4. Select different device sizes
5. Verify layout adapts
```

---

## 🔍 Troubleshooting

### "Cannot GET /api/auth/login"
- Backend not running
- Port 5000 not accessible
- Check server console for errors

### "Unexpected token in JSON"
- Backend response invalid
- Check Network tab for response
- Look at server console

### "Redirect loop"
- Auth state not persisting
- Check localStorage in DevTools
- Clear cache and try again

### "Cannot read property 'email' of null"
- User not logged in
- Try refreshing page
- Clear localStorage and login again

### Buttons not working
- Check Network tab for API calls
- Look for console errors (F12)
- Verify backend running
- Check form validation

### Styling looks wrong
- Run: npm run build
- Clear browser cache (Ctrl+Shift+Delete)
- Restart dev server

---

## 📚 Documentation Files

Create a mental map of these files in project root:

1. **MODULE_1_COMPLETION.md** - What was built
2. **NAVIGATION_GUIDE.md** - How navigation works
3. **BUILD_VERIFICATION.md** - Build status and details
4. **PAGES_OVERVIEW.md** - Each page explained
5. **TESTING_CHECKLIST.md** - 40+ test cases
6. **SESSION_SUMMARY.md** - This session's work
7. **QUICK_REFERENCE.md** - This file!

---

## ⚡ Performance Tips

### Fast Development
- Use `npm run dev` (dev server with hot reload)
- Keep DevTools Network tab open
- Use console for debugging
- Restart only when needed

### Production Build
- Use `npm run build` for optimized output
- Check dist/ folder size
- Test minified bundle
- Deploy dist/ folder

---

## 🎨 Styling Reference

### Button Colors
- **Green** - Primary actions (Login, Register, Save)
- **Blue** - Secondary actions (Dashboard, Profile)
- **Red** - Danger actions (Logout, Delete)
- **Gray** - Disabled state

### Responsive Classes
- Tailwind CSS built-in
- Breakpoints: md: (768px), lg: (1024px)
- Mobile-first approach

---

## 🔐 Security Reminders

- ✅ Passwords hashed with bcryptjs (10 salt rounds)
- ✅ Tokens in localStorage (secure for now, consider httpOnly for production)
- ✅ Access token: 15 minutes
- ✅ Refresh token: 7 days
- ✅ All passwords compared with hash before changing

### Production Considerations
- Use httpOnly cookies for tokens
- Add CSRF protection
- Implement rate limiting
- Use HTTPS
- Add input sanitization
- Implement brute force protection

---

## 📞 Quick Help

**Need to see all routes?**
- Check: server/routes/authRoutes.js

**Need to see auth logic?**
- Check: client/src/contexts/AuthContext.jsx

**Need to see page structure?**
- Check: client/src/MainApp.jsx

**Need to see styling?**
- Check: client/src/App.css

**Need API details?**
- Check: server/routes/authRoutes.js

---

## ✨ Next Steps

After testing Module 1:
1. ✅ Verify all auth flows working
2. ✅ Check database storing users correctly
3. ✅ Confirm tokens persisting
4. ✅ Test on mobile device
5. ✅ Ready for Module 2: Dashboard & Navigation

---

**Happy Testing!** 🎉

