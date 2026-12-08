import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { NetworkStatus } from './NetworkStatus'

describe('NetworkStatus', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  })

  it('warns when the browser is offline', () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })

    render(<NetworkStatus />)

    expect(screen.getByRole('status')).toHaveTextContent(/offline/i)
    expect(screen.getByRole('status')).toHaveTextContent(/do not use it for safety decisions/i)
  })

  it('shows stale data after connectivity drops and returns', () => {
    render(<NetworkStatus />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    fireEvent(window, new Event('offline'))
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i)

    fireEvent(window, new Event('online'))
    expect(screen.getByRole('status')).toHaveTextContent(/may be out of date/i)
    expect(screen.getByRole('button', { name: /refresh data/i })).toBeInTheDocument()
  })

  it('clears the stale notice when offline data is cleared', () => {
    render(<NetworkStatus />)
    fireEvent(window, new Event('offline'))
    fireEvent(window, new Event('online'))

    fireEvent(window, new Event('medicycle:clear-stale-data'))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
