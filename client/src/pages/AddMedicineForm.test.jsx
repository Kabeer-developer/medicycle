import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { AddMedicineForm } from './AddMedicineForm'
import { authenticatedRequest } from '../api'

vi.mock('../components/Sidebar', () => ({ Sidebar: () => null }))
vi.mock('../api', () => ({ authenticatedRequest: vi.fn() }))

it('provides labeled medicine fields and submits their entered values', async () => {
  authenticatedRequest.mockResolvedValue({})
  render(<MemoryRouter><AddMedicineForm /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Medicine Name *'), { target: { value: 'Example' } })
  fireEvent.change(screen.getByLabelText('Quantity *'), { target: { value: '4' } })
  fireEvent.change(screen.getByLabelText('Expiry Date *'), { target: { value: '2030-12-31' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add Medicine' }))

  await waitFor(() => expect(authenticatedRequest).toHaveBeenCalledWith('/medicines', expect.objectContaining({
    method: 'POST',
    body: expect.stringContaining('"name":"Example"'),
  })))
  expect(screen.getByRole('status')).toHaveTextContent('Medicine added!')
})

it('rejects zero when adding a medicine', () => {
  authenticatedRequest.mockReset()
  render(<MemoryRouter><AddMedicineForm /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Medicine Name *'), { target: { value: 'Example' } })
  const quantity = screen.getByLabelText('Quantity *')
  fireEvent.change(quantity, { target: { value: '0' } })
  fireEvent.change(screen.getByLabelText('Expiry Date *'), { target: { value: '2030-12-31' } })

  expect(quantity).toBeInvalid()
  fireEvent.submit(quantity.closest('form'))
  expect(screen.getByRole('alert')).toHaveTextContent('Quantity must be greater than zero')
  expect(authenticatedRequest).not.toHaveBeenCalled()
})

it('allows editing a medicine with zero stock', async () => {
  authenticatedRequest.mockReset()
    .mockResolvedValueOnce({ name: 'Existing', quantity: 0, expiryDate: '2030-01-01T00:00:00.000Z' })
    .mockResolvedValueOnce({})
  render(
    <MemoryRouter initialEntries={['/medicines/123/edit']}>
      <Routes><Route path="/medicines/:id/edit" element={<AddMedicineForm />} /></Routes>
    </MemoryRouter>
  )

  const quantity = await screen.findByLabelText('Quantity *')
  expect(quantity).toHaveValue(0)
  expect(quantity).toBeValid()
  fireEvent.click(screen.getByRole('button', { name: 'Update Medicine' }))
  await waitFor(() => expect(authenticatedRequest).toHaveBeenCalledWith('/medicines/123', expect.objectContaining({
    method: 'PUT',
    body: expect.stringContaining('"quantity":0'),
  })))
})

it('does not allow editing until the existing medicine loads and offers retry on failure', async () => {
  let rejectLoad
  authenticatedRequest.mockReset()
    .mockImplementationOnce(() => new Promise((resolve, reject) => { rejectLoad = reject }))
    .mockResolvedValueOnce({ name: 'Existing', quantity: 3, expiryDate: '2030-01-01T00:00:00.000Z' })
  render(
    <MemoryRouter initialEntries={['/medicines/123/edit']}>
      <Routes><Route path="/medicines/:id/edit" element={<AddMedicineForm />} /></Routes>
    </MemoryRouter>
  )

  expect(screen.getByRole('status')).toHaveTextContent('Loading medicine')
  expect(screen.queryByRole('button', { name: 'Update Medicine' })).not.toBeInTheDocument()
  rejectLoad(new Error('Could not load medicine'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load medicine')
  expect(screen.queryByRole('button', { name: 'Update Medicine' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByLabelText('Medicine Name *')).toHaveValue('Existing')
  expect(screen.getByLabelText('Expiry Date *')).toHaveValue('2030-01-01')
  expect(authenticatedRequest).toHaveBeenCalledTimes(2)
})
