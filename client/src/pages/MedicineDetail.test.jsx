import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { MedicineDetail } from './MedicineDetail'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../components/SafetyAssessment', () => ({ SafetyAssessment: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('shows the expiry date as a UTC calendar day', async () => {
  const expiryDate = '2030-01-01T00:00:00.000Z'
  authenticatedRequest.mockResolvedValue({
    name: 'Example', quantity: 1, status: 'Available', expiryDate,
    createdAt: expiryDate, daysUntilExpiry: 1,
  })
  render(
    <MemoryRouter initialEntries={['/medicines/123']}>
      <Routes><Route path="/medicines/:id" element={<MedicineDetail />} /></Routes>
    </MemoryRouter>
  )
  expect(await screen.findByText(`Expires: ${new Date(expiryDate).toLocaleDateString(undefined, { timeZone: 'UTC' })}`)).toBeInTheDocument()
})
