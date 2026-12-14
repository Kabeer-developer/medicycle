import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { RecallRegistry } from './RecallRegistry'
import { RecallAlerts } from './RecallAlerts'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { role: 'USER' } }) }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

beforeEach(() => { authenticatedRequest.mockReset() })

it('clears registry filters without presenting an empty result as safety clearance', async () => {
  authenticatedRequest.mockResolvedValue({ recalls: [], total: 0, page: 1, pageSize: 10 })
  render(<MemoryRouter initialEntries={['/recalls?search=example&status=Active']}><RecallRegistry /></MemoryRouter>)

  expect(await screen.findByText('This is not a safety clearance.')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Create recall notice' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByLabelText('Search recalls')).toHaveValue('')
  expect(screen.getByLabelText('Recall status')).toHaveValue('')
})

it('hides previously loaded alerts when refresh fails', async () => {
  authenticatedRequest.mockResolvedValueOnce({
    unread: 1, total: 1, pageSize: 10,
    notifications: [{
      _id: 'alert', medicineName: 'Example medicine', batchNumber: 'A', severity: 'Class I',
      reference: 'R1', match: 'Affected', createdAt: '2026-01-01', revision: 0,
      recallId: 'recall', medicineId: 'medicine',
    }],
  }).mockRejectedValueOnce(new Error('Connection failed'))
  render(<MemoryRouter><RecallAlerts /></MemoryRouter>)

  await screen.findByRole('heading', { name: 'Example medicine' })
  fireEvent.click(screen.getByRole('button', { name: 'Refresh alerts' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection failed')
  expect(screen.queryByRole('heading', { name: 'Example medicine' })).not.toBeInTheDocument()
})

it('explains that no unread alerts is not a safety clearance and allows viewing all', async () => {
  authenticatedRequest.mockResolvedValue({ unread: 0, total: 0, pageSize: 10, notifications: [] })
  render(<MemoryRouter><RecallAlerts /></MemoryRouter>)

  await screen.findByRole('heading', { name: 'No recall alerts' })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Unread alerts only' }))
  await screen.findByRole('heading', { name: 'No unread alerts' })
  expect(screen.getByText('No alerts does not mean your medicines are safe or cleared.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show all alerts' }))
  expect(screen.getByRole('checkbox', { name: 'Unread alerts only' })).not.toBeChecked()
})
