import { useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { Sidebar } from '../components/Sidebar'
import '../styles/Profile.css'

export function Profile() {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    phone: '',
  })
  const [passwordData, setPasswordData] = useState({
    oldPassword: '',
    newPassword: '',
    confirmPassword: '',
  })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const { user, updateProfile, changePassword } = useAuth()
  const navigate = useNavigate()

  if (user && formData.firstName === '' && formData.lastName === '' && formData.phone === '') {
    setFormData({
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      phone: user.phone || '',
    })
  }

  function handleProfileChange(e) {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  function handlePasswordChange(e) {
    const { name, value } = e.target
    setPasswordData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleProfileSubmit = useCallback(
    async (e) => {
      e.preventDefault()
      setError('')
      setSuccess('')
      setLoading(true)

      try {
        await updateProfile(formData.firstName, formData.lastName, formData.phone)
        setSuccess('Profile updated successfully.')
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    },
    [formData, updateProfile]
  )

  const handlePasswordSubmit = useCallback(
    async (e) => {
      e.preventDefault()
      setError('')
      setSuccess('')

      if (passwordData.newPassword !== passwordData.confirmPassword) {
        setError('New passwords do not match.')
        return
      }

      if (passwordData.newPassword.length < 6) {
        setError('New password must be at least 6 characters.')
        return
      }

      setLoading(true)
      try {
        await changePassword(passwordData.oldPassword, passwordData.newPassword)
        navigate('/login', {
          replace: true,
          state: { message: 'Password changed. Sign in again with your new password.' },
        })
        setPasswordData({
          oldPassword: '',
          newPassword: '',
          confirmPassword: '',
        })
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    },
    [passwordData, changePassword, navigate]
  )

  return (
    <div className="dashboard-layout">
      <Sidebar />
      <main className="profile-main">
        <div className="profile-header">
          <div>
            <h1>Profile Settings</h1>
            <p className="profile-subtitle">{user?.email}</p>
          </div>
        </div>

        {error && (
          <div className="alert alert-error">{error}</div>
        )}

        {success && (
          <div className="alert alert-success">{success}</div>
        )}

        <div className="profile-content">
          <section className="profile-section">
            <h2>Personal Information</h2>
            <form onSubmit={handleProfileSubmit} className="profile-form">
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="firstName">First Name</label>
                  <input
                    id="firstName"
                    name="firstName"
                    type="text"
                    value={formData.firstName}
                    onChange={handleProfileChange}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="lastName">Last Name</label>
                  <input
                    id="lastName"
                    name="lastName"
                    type="text"
                    value={formData.lastName}
                    onChange={handleProfileChange}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="phone">Phone Number</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={handleProfileChange}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary"
              >
                {loading ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </section>

          <section className="profile-section">
            <h2>Change Password</h2>
            <form onSubmit={handlePasswordSubmit} className="profile-form">
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="oldPassword">Current Password</label>
                  <input
                    id="oldPassword"
                    name="oldPassword"
                    type="password"
                    value={passwordData.oldPassword}
                    onChange={handlePasswordChange}
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="newPassword">New Password</label>
                  <input
                    id="newPassword"
                    name="newPassword"
                    type="password"
                    value={passwordData.newPassword}
                    onChange={handlePasswordChange}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="confirmPassword">Confirm New Password</label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    value={passwordData.confirmPassword}
                    onChange={handlePasswordChange}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary"
              >
                {loading ? 'Updating...' : 'Change Password'}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  )
}
