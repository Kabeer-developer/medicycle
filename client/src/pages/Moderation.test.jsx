import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { AbuseModeration } from './AbuseModeration'
import { MyReports, ReportForm } from './Reports'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'moderator', role: 'ADMIN' } }) }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

const report = {
  _id: 'report', targetType: 'User', category: 'Privacy', target: { label: 'Example user', status: 'active' },
  reporter: { displayName: 'Example reporter' }, createdAt: '2026-01-01', status: 'Open',
  description: 'Example report details', history: [], version: 3,
}

beforeEach(() => { authenticatedRequest.mockReset() })

it('switches between distinct moderation data shapes and hides results after a failed reload', async () => {
  let failEvents = false
  authenticatedRequest.mockImplementation((path) => {
    if (path.includes('/events')) return failEvents
      ? Promise.reject(new Error('Connection failed'))
      : Promise.resolve({ events: [{ _id: 'event', eventType: 'Example signal', createdAt: '2026-01-01', severity: 'Warning', summary: 'Example event' }], page: 1, pageSize: 20, total: 1 })
    if (path.includes('/users')) return Promise.resolve({ users: [], page: 1, pageSize: 20, total: 0 })
    return Promise.resolve({ reports: [report], page: 1, pageSize: 20, total: 1 })
  })
  render(<MemoryRouter><AbuseModeration /></MemoryRouter>)

  expect(await screen.findByText('Example report details')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Trust events' }))
  expect(await screen.findByRole('heading', { name: 'Example signal' })).toBeInTheDocument()
  failEvents = true
  fireEvent.change(screen.getByLabelText('Event severity'), { target: { value: 'High' } })
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load moderation records')
  expect(screen.queryByRole('heading', { name: 'Example signal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Accounts' }))
  expect(await screen.findByRole('heading', { name: 'Search for an account' })).toBeInTheDocument()
})

it('requires a reason and submits the report version for moderation', async () => {
  authenticatedRequest.mockImplementation((path, options) => options?.method === 'PATCH'
    ? Promise.resolve({})
    : Promise.resolve({ reports: [report], page: 1, pageSize: 20, total: 1 }))
  render(<MemoryRouter><AbuseModeration /></MemoryRouter>)

  fireEvent.click(await screen.findByRole('button', { name: 'Resolve' }))
  expect(screen.getByRole('alert')).toHaveTextContent('at least 10 characters')
  fireEvent.change(screen.getByLabelText('Investigation / resolution reason (10-1000 characters)'), { target: { value: 'Reviewed the report' } })
  fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
  await waitFor(() => expect(authenticatedRequest).toHaveBeenCalledWith(
    '/moderation/admin/reports/report', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ action: 'Resolve', reason: 'Reviewed the report', version: 3 }),
    })
  ))
})

it('does not show old personal reports after a page load fails and allows retry', async () => {
  authenticatedRequest.mockResolvedValueOnce({ reports: [report], page: 1, pageSize: 1, total: 2 })
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce({ reports: [], page: 2, pageSize: 1, total: 1 })
  render(<MemoryRouter><MyReports /></MemoryRouter>)

  expect(await screen.findByText('Example report details')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your reports')
  expect(screen.queryByText('Example report details')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('Page 2')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
})

it('preserves the privacy warning and report submission details', async () => {
  authenticatedRequest.mockResolvedValue({})
  render(<MemoryRouter initialEntries={['/reports/new?type=Review&id=example']}><Routes>
    <Route path="/reports/new" element={<ReportForm />} />
    <Route path="/reports/mine" element={<p>Report submitted</p>} />
  </Routes></MemoryRouter>)

  expect(screen.getByText(/Do not include health, medicine, contact/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Details (20-1000 characters)'), { target: { value: 'This is a specific concern to review.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Submit private report' }))
  expect(await screen.findByText('Report submitted')).toBeInTheDocument()
  expect(authenticatedRequest).toHaveBeenCalledWith('/moderation', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ targetType: 'Review', targetId: 'example', category: 'Harassment', description: 'This is a specific concern to review.' }),
  }))
})
