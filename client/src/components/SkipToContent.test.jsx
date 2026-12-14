import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { SkipToContent } from './SkipToContent'

it('moves keyboard focus to the current main content', () => {
  render(<><SkipToContent /><main><h1>Page content</h1></main></>)

  fireEvent.click(screen.getByRole('button', { name: 'Skip to main content' }))
  expect(screen.getByRole('main')).toHaveFocus()
})
