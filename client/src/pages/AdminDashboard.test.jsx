import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { AdminDashboard } from './AdminDashboard'
import { authenticatedRequest } from '../api'
import { useAuth } from '../contexts/AuthContext'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

const emptyAudit = { total: 0, page: 1, pageSize: 20, entries: [] }

beforeEach(() => {
  authenticatedRequest.mockReset()
  useAuth.mockReturnValue({ user: { role: 'ADMIN' } })
})

it('redirects non-administrators without requesting admin data', async () => {
  useAuth.mockReturnValue({ user: { role: 'USER' } })
  render(<MemoryRouter initialEntries={['/admin']}><Routes>
    <Route path="/admin" element={<AdminDashboard />} />
    <Route path="/unauthorized" element={<h1>Access Denied</h1>} />
  </Routes></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: 'Access Denied' })).toBeInTheDocument()
  expect(authenticatedRequest).not.toHaveBeenCalled()
})

it('keeps audit logs and management links available when the overview fails', async () => {
  authenticatedRequest.mockImplementation((path) => path.startsWith('/admin/audit')
    ? Promise.resolve(emptyAudit)
    : Promise.reject(new Error('Overview unavailable')))
  render(<MemoryRouter><AdminDashboard /></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load platform overview')
  expect(await screen.findByText('No audit events match the current filters.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Organization verification/ })).toHaveAttribute('href', '/admin/organizations')
})

it('hides old audit results on a failed filter change and allows an independent retry', async () => {
  let failAudit = false
  authenticatedRequest.mockImplementation((path) => {
    if (!path.startsWith('/admin/audit')) return Promise.reject(new Error('Overview unavailable'))
    if (failAudit) return Promise.reject(new Error('Audit unavailable'))
    return Promise.resolve({
      ...emptyAudit,
      total: 1,
      entries: [{ _id: 'event', createdAt: '2026-01-01', entityType: 'Account', action: 'Original event' }],
    })
  })
  render(<MemoryRouter><AdminDashboard /></MemoryRouter>)

  expect(await screen.findByText('Original event')).toBeInTheDocument()
  failAudit = true
  fireEvent.change(screen.getByLabelText('Event type'), { target: { value: 'Recall' } })
  expect(await screen.findByText(/Unable to load audit entries/)).toBeInTheDocument()
  expect(screen.queryByText('Original event')).not.toBeInTheDocument()

  failAudit = false
  fireEvent.click(screen.getByRole('button', { name: 'Refresh logs' }))
  expect(await screen.findByText('Original event')).toBeInTheDocument()
  await waitFor(() => expect(authenticatedRequest).toHaveBeenLastCalledWith(
    '/admin/audit?page=1&entityType=Recall', expect.anything()
  ))
})
