import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { ImpactDashboard } from './ImpactDashboard'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

function impact(scope) {
  return {
    scope,
    factual: { completedDonations: 2, medicineUnits: 7 },
    ...(scope === 'personal' ? { received: { completedDonations: 1, medicineUnits: 3 } } : {}),
    estimates: {
      estimatedWasteDivertedKg: 0.14, estimatedEconomicValueInr: 175,
      methodology: {
        environmentalFactorKgPerUnit: 0.02, environmentalDescription: 'Illustrative waste proxy.',
        economicFactorInrPerUnit: 25, economicDescription: 'Illustrative value proxy.',
      },
    },
    supplyDemand: { availableListedUnits: 1, activeListings: 1, pendingRequests: 2, requestedUnits: 3 },
    monthlyTrends: [{ key: '2026-01', label: 'Jan 2026', medicineUnits: 7, completedDonations: 2 }],
    yearlyTrends: [{ year: 2026, medicineUnits: 7, completedDonations: 2 }],
  }
}

beforeEach(() => { authenticatedRequest.mockReset() })

it('shows personal impact from the server and preserves the estimate methodology', async () => {
  authenticatedRequest.mockResolvedValue(impact('personal'))
  render(<MemoryRouter><ImpactDashboard /></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: 'Factual impact' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Donations received' })).toBeInTheDocument()
  expect(screen.getByText('Illustrative waste proxy.', { exact: false })).toBeInTheDocument()
  expect(screen.getByText('Platform totals are aggregated and do not expose user or organization identities.', { exact: false })).toBeInTheDocument()
  expect(authenticatedRequest).toHaveBeenCalledWith('/impact/me', expect.anything())
  const chart = screen.getByRole('list', { name: 'Monthly donation trend · last 12 months, medicine units donated' })
  expect(within(chart).getByText('2 completed donations')).toBeInTheDocument()
})

it('switches scope and hides old figures when a refresh fails', async () => {
  authenticatedRequest.mockResolvedValueOnce(impact('personal'))
    .mockResolvedValueOnce(impact('platform'))
    .mockRejectedValueOnce(new Error('Connection failed'))
    .mockResolvedValueOnce(impact('platform'))
  render(<MemoryRouter><ImpactDashboard /></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: 'Donations received' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Platform' }))
  expect(await screen.findByRole('button', { name: 'Platform', pressed: true })).toBeInTheDocument()
  expect(await screen.findByRole('heading', { name: 'Factual impact' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Donations received' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load impact analytics')
  expect(screen.queryByRole('heading', { name: 'Factual impact' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByRole('heading', { name: 'Factual impact' })).toBeInTheDocument()
})

it('surfaces unavailable organization analytics without showing another scope', async () => {
  authenticatedRequest.mockResolvedValueOnce(impact('personal'))
    .mockRejectedValueOnce(new Error('Organization owner required.'))
  render(<MemoryRouter><ImpactDashboard /></MemoryRouter>)

  await screen.findByRole('heading', { name: 'Factual impact' })
  fireEvent.click(screen.getByRole('button', { name: 'Organization' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Organization owner required.')
  expect(screen.queryByRole('heading', { name: 'Factual impact' })).not.toBeInTheDocument()
})
