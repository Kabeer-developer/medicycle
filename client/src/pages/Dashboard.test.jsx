import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { Dashboard } from './Dashboard'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: 'Test' } }) }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

beforeEach(() => {
  authenticatedRequest.mockReset()
})

function response(path) {
  if (path === '/medicines/stats') return { total: 1, available: 1, expiring: 0, expired: 0, availableForDonation: 0 }
  if (path === '/medicines/activities') return []
  if (path === '/expiry') return { reminders: [], summary: { within7Days: 0, expired: 0 } }
  if (path === '/requests?scope=incoming&status=Pending&page=1') return { total: 4 }
  if (path === '/handovers?scope=outgoing&page=1') return {
    handovers: [{ _id: 'one', medicine: { name: 'Example medicine' }, status: 'Completed' }],
  }
  if (path === '/notifications/unread-count') return { unread: 2 }
  throw new Error(`Unexpected request: ${path}`)
}

it('shows actual incoming pending requests, donation handovers and unread notifications', async () => {
  authenticatedRequest.mockImplementation(async (path) => response(path))
  render(<MemoryRouter><Dashboard /></MemoryRouter>)

  const overview = await screen.findByRole('region', { name: 'Activity at a glance' })
  expect(await within(overview).findByText('Example medicine')).toBeInTheDocument()
  expect(within(overview).getByText('4')).toBeInTheDocument()
  expect(within(overview).getByText('2')).toBeInTheDocument()
  expect(within(overview).getByText('Completed')).toBeInTheDocument()
  expect(within(overview).getByRole('link', { name: /received requests/i })).toHaveAttribute('href', '/requests?scope=incoming')
})

it('shows a failed summary separately and retries without hiding other data', async () => {
  let fail = true
  authenticatedRequest.mockImplementation(async (path) => {
    if (path.startsWith('/requests?') && fail) throw new Error('Requests unavailable')
    return response(path)
  })
  render(<MemoryRouter><Dashboard /></MemoryRouter>)

  const overview = await screen.findByRole('region', { name: 'Activity at a glance' })
  expect(await within(overview).findByRole('alert')).toHaveTextContent('Requests unavailable')
  expect(await within(overview).findByText('Example medicine')).toBeInTheDocument()
  expect(within(overview).getByText('2')).toBeInTheDocument()
  fail = false
  fireEvent.click(within(overview).getByRole('button', { name: 'Refresh' }))
  expect(await within(overview).findByText('4')).toBeInTheDocument()
})

it('keeps donation summaries available if inventory statistics fail', async () => {
  authenticatedRequest.mockImplementation(async (path) => {
    if (path === '/medicines/stats') throw new Error('Inventory unavailable')
    return response(path)
  })
  render(<MemoryRouter><Dashboard /></MemoryRouter>)
  expect(await screen.findByText('Inventory unavailable')).toBeInTheDocument()
  expect(await screen.findByText('Example medicine')).toBeInTheDocument()
})
