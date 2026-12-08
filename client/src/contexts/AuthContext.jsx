/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useCallback } from 'react'
import { initializeAuth } from './authUtils'
import { clearOfflineData } from '../api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState(initializeAuth)

  const register = useCallback(async (email, password, firstName = '', lastName = '') => {
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, firstName, lastName }),
    })

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error)
    }

    localStorage.setItem('accessToken', data.accessToken)
    localStorage.setItem('refreshToken', data.refreshToken)
    localStorage.setItem('user', JSON.stringify(data.user))

    setAuthState({
      user: data.user,
      token: data.accessToken,
      refreshToken: data.refreshToken,
    })

    return data.user
  }, [])

  const login = useCallback(async (email, password) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error)
    }

    localStorage.setItem('accessToken', data.accessToken)
    localStorage.setItem('refreshToken', data.refreshToken)
    localStorage.setItem('user', JSON.stringify(data.user))

    setAuthState({
      user: data.user,
      token: data.accessToken,
      refreshToken: data.refreshToken,
    })

    return data.user
  }, [])

  const logout = useCallback(async () => {
    clearOfflineData()
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: authState.refreshToken }),
      })
    } catch {
      // Log out regardless of API response
    }

    localStorage.removeItem('accessToken')
    localStorage.removeItem('refreshToken')
    localStorage.removeItem('user')

    setAuthState({
      user: null,
      token: null,
      refreshToken: null,
    })
  }, [authState.refreshToken])

  const refreshAccessToken = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: authState.refreshToken }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error)
      }

      localStorage.setItem('accessToken', data.accessToken)
      localStorage.setItem('refreshToken', data.refreshToken)
      setAuthState((prev) => ({
        ...prev,
        token: data.accessToken,
        refreshToken: data.refreshToken,
      }))

      return data.accessToken
    } catch (error) {
      await logout()
      throw error
    }
  }, [authState.refreshToken, logout])

  const updateProfile = useCallback(async (firstName, lastName, phone) => {
    const response = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authState.token}`,
      },
      body: JSON.stringify({ firstName, lastName, phone }),
    })

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error)
    }

    localStorage.setItem('user', JSON.stringify(data.user))
    setAuthState((prev) => ({
      ...prev,
      user: data.user,
    }))

    return data.user
  }, [authState.token])

  const changePassword = useCallback(async (oldPassword, newPassword) => {
    const response = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authState.token}`,
      },
      body: JSON.stringify({ oldPassword, newPassword }),
    })

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error)
    }

    await logout()
    return data
  }, [authState.token, logout])

  const contextValue = {
    user: authState.user,
    token: authState.token,
    loading: false,
    register,
    login,
    logout,
    refreshAccessToken,
    updateProfile,
    changePassword,
  }

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
