import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { Sidebar } from './Sidebar'
import { useAuth } from '../contexts/AuthContext'
import { authenticatedRequest } from '../api'

vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('keeps navigation accessible and marks the active medicine route', async () => {
  useAuth.mockReturnValue({ user: { id: 'user', role: 'USER' }, logout: vi.fn() })
  authenticatedRequest.mockResolvedValue({ unread: 2 })
  render(<MemoryRouter initialEntries={['/medicines/123']}><Sidebar /></MemoryRouter>)

  expect(screen.getByRole('link', { name: 'My Medicines' })).toHaveAttribute('aria-current', 'page')
  expect(await screen.findByRole('link', { name: 'Notifications (2)' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Admin Dashboard' })).not.toBeInTheDocument()
})

it('shows admin navigation only to an administrator', () => {
  useAuth.mockReturnValue({ user: { id: 'admin', role: 'ADMIN' }, logout: vi.fn() })
  authenticatedRequest.mockResolvedValue({ unread: 0 })
  render(<MemoryRouter><Sidebar /></MemoryRouter>)

  expect(screen.getByRole('link', { name: 'Admin Dashboard' })).toHaveAttribute('href', '/admin')
  expect(screen.getByRole('link', { name: 'Safety Reviews' })).toBeInTheDocument()
})

it('expands navigation and collapses on Escape or link selection', () => {
  useAuth.mockReturnValue({ user: { id: 'user', role: 'USER' }, logout: vi.fn() })
  authenticatedRequest.mockResolvedValue({ unread: 0 })
  render(<MemoryRouter><Sidebar /></MemoryRouter>)

  const toggle = screen.getByRole('button', { name: 'Expand navigation' })
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveFocus()

  fireEvent.click(toggle)
  fireEvent.click(screen.getByRole('link', { name: 'My Medicines' }))
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('link', { name: 'Admin Dashboard' })).not.toBeInTheDocument()
})

it('keeps the notification destination identifiable when its count fails', async () => {
  useAuth.mockReturnValue({ user: { id: 'user', role: 'USER' }, logout: vi.fn() })
  authenticatedRequest.mockRejectedValue(new Error('Unavailable'))
  render(<MemoryRouter><Sidebar /></MemoryRouter>)

  expect(await screen.findByRole('link', { name: 'Notifications (count unavailable)' })).toHaveAttribute('href', '/notifications')
})
