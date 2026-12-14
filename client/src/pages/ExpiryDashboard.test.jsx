import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { ExpiryDashboard } from './ExpiryDashboard'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('makes the expiry inventory scrollable by keyboard', async () => {
  authenticatedRequest.mockResolvedValue({
    checkedAt: '2026-01-01', summary: { total: 1, safe: 1, expiring: 0, expired: 0 },
    reminders: [], medicines: [{
      _id: 'medicine', name: 'Example', quantity: 1, expiryDate: '2030-01-01',
      status: 'Available', daysUntilExpiry: 100, recommendation: 'Check the label.',
    }],
  })
  render(<MemoryRouter><ExpiryDashboard /></MemoryRouter>)

  const region = await screen.findByRole('region', { name: 'Expiry inventory' })
  region.focus()
  expect(region).toHaveFocus()
  expect(region).toHaveTextContent('Check the label.')
})
