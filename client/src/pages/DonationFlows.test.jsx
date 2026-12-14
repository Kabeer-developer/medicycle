import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { DonationForm } from './DonationForm'
import { DonationDetail } from './DonationDetail'
import { Requests } from './Requests'
import { Reservations } from './Reservations'
import { Handovers } from './Handovers'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

beforeEach(() => { authenticatedRequest.mockReset() })

it('distinguishes an inventory load failure from an empty inventory and allows retry', async () => {
  let shouldFail = true
  authenticatedRequest.mockImplementation((path) => {
    if (path === '/organizations/me') return Promise.resolve({ organization: null })
    if (shouldFail) return Promise.reject(new Error('Connection failed'))
    return Promise.resolve([])
  })
  render(<MemoryRouter><DonationForm /></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your inventory')
  expect(screen.queryByRole('heading', { name: 'No eligible inventory available' })).not.toBeInTheDocument()
  shouldFail = false
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('heading', { name: 'No eligible inventory available' })).toBeInTheDocument()
})

it('does not offer requests when the listing safety assessment is unavailable', async () => {
  authenticatedRequest.mockResolvedValue({
    _id: 'listing', status: 'Active', canManage: false, quantity: 5, availableQuantity: 5,
    reservedQuantity: 0, medicine: { _id: 'medicine', name: 'Example', expiryDate: '2030-01-01' },
    donor: { displayName: 'Donor' }, createdAt: '2026-01-01', updatedAt: '2026-01-01', safety: null,
  })
  render(<MemoryRouter initialEntries={['/donations/listing']}><Routes>
    <Route path="/donations/:id" element={<DonationDetail />} />
  </Routes></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Safety assessment unavailable')
  expect(screen.queryByRole('heading', { name: 'Request this donation' })).not.toBeInTheDocument()
})

it('requires a new unused-stock confirmation after changing the selected medicine', async () => {
  const safety = { eligible: true, outcome: 'Eligible', reasons: [], warnings: [], checkedAt: '2026-01-01' }
  authenticatedRequest.mockImplementation((path) => Promise.resolve(path === '/medicines'
    ? [{ _id: 'one', name: 'First', quantity: 5, safety }, { _id: 'two', name: 'Second', quantity: 3, safety }]
    : { organization: null }))
  render(<MemoryRouter><DonationForm /></MemoryRouter>)

  const selection = await screen.findByLabelText('Medicine from inventory *')
  fireEvent.change(selection, { target: { value: 'one' } })
  const confirmation = screen.getByRole('checkbox', { name: /I confirm these units are unused/ })
  fireEvent.click(confirmation)
  expect(confirmation).toBeChecked()
  fireEvent.change(selection, { target: { value: 'two' } })
  expect(confirmation).not.toBeChecked()
})

it('does not submit a listing quantity below the reserved amount', async () => {
  authenticatedRequest.mockResolvedValue({
    _id: 'listing', canManage: true, status: 'Active', quantity: 5, reservedQuantity: 3,
    inventoryQuantity: 10, description: '', medicine: { _id: 'medicine', name: 'Example' },
    safety: { eligible: true, outcome: 'Eligible', reasons: [], warnings: [], checkedAt: '2026-01-01' },
  })
  render(<MemoryRouter initialEntries={['/donations/listing/edit']}><Routes>
    <Route path="/donations/:id/edit" element={<DonationForm />} />
  </Routes></MemoryRouter>)

  const quantity = await screen.findByLabelText('Donation quantity *')
  fireEvent.change(quantity, { target: { value: '2' } })
  fireEvent.click(screen.getByRole('checkbox', { name: /I confirm these units are unused/ }))
  fireEvent.submit(quantity.closest('form'))
  expect(screen.getByRole('alert')).toHaveTextContent('not below the reserved quantity')
  expect(authenticatedRequest).toHaveBeenCalledTimes(1)
})

it.each([
  [Requests, 'outgoing', 'Requests received', { requests: [], total: 0, pageSize: 10 }, 'No outgoing requests', 'No incoming requests'],
  [Reservations, 'outgoing', 'On your listings', { reservations: [], total: 0, pageSize: 10 }, 'No reservations made', 'No reservations on your listings'],
  [Handovers, 'all', 'You receive', { handovers: [], total: 0, pageSize: 10 }, 'No handovers yet', 'No handovers yet'],
])('hides stale %s results after a scope load fails and permits retry', async (Component, initialScope, nextLabel, result, initialEmpty, nextEmpty) => {
  let fail = true
  authenticatedRequest.mockImplementation((path) =>
    path.includes(`scope=${initialScope}`) || !fail
      ? Promise.resolve(result)
      : Promise.reject(new Error('Connection failed')))
  render(<MemoryRouter><Component /></MemoryRouter>)

  expect(await screen.findByRole('heading', { name: initialEmpty })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: nextLabel }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection failed')
  expect(screen.queryByRole('heading', { name: nextEmpty })).not.toBeInTheDocument()
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('heading', { name: nextEmpty })).toBeInTheDocument()
})
