import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Login } from './pages/Login'
import { Register } from './pages/Register'
import { Dashboard } from './pages/Dashboard'
import { Profile } from './pages/Profile'
import { Unauthorized } from './pages/Unauthorized'
import { MedicinesList } from './pages/MedicinesList'
import { AddMedicineForm } from './pages/AddMedicineForm'
import { MedicineDetail } from './pages/MedicineDetail'
import App from './App'

export default function MainApp() {
  return (
    <Router>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/unauthorized" element={<Unauthorized />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />

          <Route
            path="/medicines"
            element={
              <ProtectedRoute>
                <MedicinesList />
              </ProtectedRoute>
            }
          />

          <Route
            path="/medicines/:id"
            element={
              <ProtectedRoute>
                <MedicineDetail />
              </ProtectedRoute>
            }
          />

          <Route
            path="/medicines/add"
            element={
              <ProtectedRoute>
                <AddMedicineForm />
              </ProtectedRoute>
            }
          />

          <Route
            path="/medicines/:id/edit"
            element={
              <ProtectedRoute>
                <AddMedicineForm />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  )
}

