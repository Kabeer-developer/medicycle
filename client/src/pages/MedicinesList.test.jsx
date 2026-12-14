import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { MedicinesList } from './MedicinesList'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('distinguishes an empty search from an empty inventory and clears filters', async () => {
  authenticatedRequest.mockResolvedValue([])
  render(<MemoryRouter><MedicinesList /></MemoryRouter>)

  await screen.findByRole('heading', { name: 'No medicines yet' })
  fireEvent.change(screen.getByRole('textbox', { name: 'Search medicines' }), { target: { value: 'missing' } })
  await screen.findByRole('heading', { name: 'No matching medicines' })
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(await screen.findByRole('heading', { name: 'No medicines yet' })).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Search medicines' })).toHaveValue('')
})

it('shows inventory expiry dates as UTC calendar days', async () => {
  const expiryDate = '2030-01-01T00:00:00.000Z'
  authenticatedRequest.mockResolvedValue([{
    _id: '123', name: 'Example', quantity: 1, status: 'Available', expiryDate,
  }])
  render(<MemoryRouter><MedicinesList /></MemoryRouter>)
  const table = await screen.findByRole('region', { name: 'Medicine inventory' })
  expect(table).toHaveTextContent(new Date(expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' }))
  expect(table).toHaveAttribute('tabindex', '0')
})

it('announces inventory loading failures and retries', async () => {
  authenticatedRequest.mockReset()
    .mockRejectedValueOnce(new Error('Inventory unavailable'))
    .mockResolvedValueOnce([])
  render(<MemoryRouter><MedicinesList /></MemoryRouter>)

  expect(await screen.findByRole('alert')).toHaveTextContent('Inventory unavailable')
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('heading', { name: 'No medicines yet' })).toBeInTheDocument()
})
