import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { useAuth } from './contexts/AuthContext'

vi.mock('./contexts/AuthContext', () => ({
  useAuth: vi.fn(),
}))

describe('home page', () => {
  beforeEach(() => {
    useAuth.mockReturnValue({ user: null, logout: vi.fn() })
  })

  it('introduces the platform and provides sign-in and registration actions', () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/good medicine deserves a second chance/i)
    expect(screen.getByRole('heading', { name: /three steps toward less waste/i })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /get started|create account|create your free account/i }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: /log in/i }).length).toBeGreaterThan(0)
  })

  it('shows account actions for signed-in users and logs out', async () => {
    const logout = vi.fn().mockResolvedValue(undefined)
    useAuth.mockReturnValue({
      user: { email: 'member@example.com' },
      logout,
    })

    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )

    const navigation = within(screen.getByRole('navigation', { name: /main navigation/i }))
    expect(navigation.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute('href', '/dashboard')
    expect(navigation.getByRole('link', { name: 'Profile', exact: true })).toHaveAttribute('href', '/profile')
    expect(screen.queryByRole('link', { name: /create account/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /log out/i }))
    await waitFor(() => expect(logout).toHaveBeenCalledOnce())
  })
})
