import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Profile } from './Profile'
import { useAuth } from '../contexts/AuthContext'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }))

it('allows all profile fields to be cleared without restoring the previous values', () => {
  useAuth.mockReturnValue({
    user: { firstName: 'Alex', lastName: 'Example', phone: '123' },
    updateProfile: vi.fn(), changePassword: vi.fn(),
  })
  render(<MemoryRouter><Profile /></MemoryRouter>)

  for (const name of ['First Name', 'Last Name', 'Phone Number']) {
    fireEvent.change(screen.getByLabelText(name), { target: { value: '' } })
    expect(screen.getByLabelText(name)).toHaveValue('')
  }
})

it('announces mismatched password errors without submitting', () => {
  const changePassword = vi.fn()
  useAuth.mockReturnValue({ user: {}, updateProfile: vi.fn(), changePassword })
  render(<MemoryRouter><Profile /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'password1' } })
  fireEvent.change(screen.getByLabelText('Confirm New Password'), { target: { value: 'password2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Change Password' }))
  expect(screen.getByRole('alert')).toHaveTextContent('New passwords do not match')
  expect(changePassword).not.toHaveBeenCalled()
})
