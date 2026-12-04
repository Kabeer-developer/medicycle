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
import { Scanner } from './pages/Scanner'
import { ExpiryDashboard } from './pages/ExpiryDashboard'
import { InventoryInsights } from './pages/InventoryInsights'
import { DonationMarketplace } from './pages/DonationMarketplace'
import { DonationForm } from './pages/DonationForm'
import { DonationDetail } from './pages/DonationDetail'
import { SafetyReviews } from './pages/SafetyReviews'
import { RecallRegistry, RecallDetail } from './pages/RecallRegistry'
import { RecallForm } from './pages/RecallForm'
import { RecallAlerts } from './pages/RecallAlerts'
import { LocationSettings } from './pages/LocationSettings'
import { DonationMatching } from './pages/DonationMatching'
import { Requests } from './pages/Requests'
import { Reservations } from './pages/Reservations'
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

          <Route
            path="/scanner"
            element={
              <ProtectedRoute>
                <Scanner />
              </ProtectedRoute>
            }
          />

          <Route path="/expiry" element={<ProtectedRoute><ExpiryDashboard /></ProtectedRoute>} />
          <Route path="/insights" element={<ProtectedRoute><InventoryInsights /></ProtectedRoute>} />
          <Route path="/donations" element={<ProtectedRoute><DonationMarketplace /></ProtectedRoute>} />
          <Route path="/donations/new" element={<ProtectedRoute><DonationForm /></ProtectedRoute>} />
          <Route path="/donations/:id" element={<ProtectedRoute><DonationDetail /></ProtectedRoute>} />
          <Route path="/donations/:id/edit" element={<ProtectedRoute><DonationForm /></ProtectedRoute>} />
          <Route path="/safety/reviews" element={<ProtectedRoute><SafetyReviews /></ProtectedRoute>} />
          <Route path="/recalls" element={<ProtectedRoute><RecallRegistry /></ProtectedRoute>} />
          <Route path="/recalls/new" element={<ProtectedRoute><RecallForm key="new" /></ProtectedRoute>} />
          <Route path="/recalls/:id" element={<ProtectedRoute><RecallDetail /></ProtectedRoute>} />
          <Route path="/recalls/:id/edit" element={<ProtectedRoute><RecallForm key="edit" /></ProtectedRoute>} />
          <Route path="/recall-alerts" element={<ProtectedRoute><RecallAlerts /></ProtectedRoute>} />
          <Route path="/location" element={<ProtectedRoute><LocationSettings /></ProtectedRoute>} />
          <Route path="/matches" element={<ProtectedRoute><DonationMatching /></ProtectedRoute>} />
          <Route path="/requests" element={<ProtectedRoute><Requests /></ProtectedRoute>} />
          <Route path="/reservations" element={<ProtectedRoute><Reservations /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </Router>
  )
}

