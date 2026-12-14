import { Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

function RouteLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-mc-canvas">
      <p className="mc-loading" role="status">Loading...</p>
    </div>
  )
}

export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <RouteLoading />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return children
}

export function RoleBasedRoute({ children, requiredRole }) {
  const { user, loading } = useAuth()

  if (loading) {
    return <RouteLoading />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (requiredRole && user.role !== requiredRole) {
    return <Navigate to="/unauthorized" replace />
  }

  return children
}
