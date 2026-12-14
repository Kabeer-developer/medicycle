import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Button } from './Button'

it('does not submit a form unless explicitly configured as a submit button', () => {
  const onSubmit = vi.fn((event) => event.preventDefault())
  render(<form onSubmit={onSubmit}>
    <Button>Cancel</Button>
    <Button type="submit" variant="primary">Save</Button>
  </form>)

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(onSubmit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(onSubmit).toHaveBeenCalledTimes(1)
})
