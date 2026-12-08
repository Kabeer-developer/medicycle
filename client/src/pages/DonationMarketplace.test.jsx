import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { DonationMarketplace } from './DonationMarketplace'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

const otherDonorListing = {
  _id: 'listing-1',
  status: 'Active',
  quantity: 5,
  availableQuantity: 5,
  reservedQuantity: 0,
  donor: { displayName: 'Another donor' },
  medicine: { name: 'Example tablet', form: 'Tablet', expiryDate: '2030-01-01' },
  description: '',
  reasons: [],
  safety: { warnings: [] },
  canManage: false,
}

beforeEach(() => {
  authenticatedRequest.mockReset()
})

it('displays available listings from other donors in normal browsing', async () => {
  authenticatedRequest.mockResolvedValue([otherDonorListing])

  render(<MemoryRouter><DonationMarketplace /></MemoryRouter>)

  expect(await screen.findByRole('link', { name: 'Example tablet' })).toHaveAttribute('href', '/donations/listing-1')
  expect(screen.getByText('Donor: Another donor')).toBeInTheDocument()
})

it('clears nearby location as well as filters when returning to normal browsing', async () => {
  authenticatedRequest.mockImplementation((path) => {
    if (path === '/location') return Promise.resolve({ location: { latitude: 10, longitude: 20 } })
    if (path === '/donations/nearby') return Promise.resolve([])
    return Promise.resolve([otherDonorListing])
  })

  render(<MemoryRouter><DonationMarketplace /></MemoryRouter>)
  await screen.findByRole('link', { name: 'Example tablet' })
  fireEvent.click(screen.getByRole('button', { name: 'Use my saved area' }))
  await screen.findByText(/nearby search is on/i)
  await screen.findByRole('heading', { name: 'No matching listings' })

  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))

  expect(await screen.findByRole('link', { name: 'Example tablet' })).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByText(/nearby search is on/i)).not.toBeInTheDocument())
  expect(authenticatedRequest).toHaveBeenLastCalledWith('/donations?', expect.any(Object))
})
