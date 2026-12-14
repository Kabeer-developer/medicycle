import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { InventoryInsights } from './InventoryInsights'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('lets users clear filters that hide priority reviews', async () => {
  authenticatedRequest.mockResolvedValue({
    source: 'rules', generatedAt: '2026-01-01', summary: { totalMedicines: 1 },
    recommendations: [{
      medicineId: '1', name: 'Example', priority: 'high', quantity: 1, expiryDate: '2030-01-01',
      status: 'Available', action: { label: 'Review', description: 'Check the pack.' }, reasons: [],
    }],
  })
  render(<MemoryRouter><InventoryInsights /></MemoryRouter>)
  await screen.findByRole('heading', { name: 'Example' })
  fireEvent.change(screen.getByLabelText('Search insight medicines'), { target: { value: 'missing' } })
  expect(screen.getByText('No medicines match these filters.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(screen.getByRole('heading', { name: 'Example' })).toBeInTheDocument()
})
