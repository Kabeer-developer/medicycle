export function SkipToContent() {
  function skip() {
    const main = document.querySelector('main')
    if (!main) return
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
    main.focus()
  }

  return <button type="button" className="skip-to-content" onClick={skip}>Skip to main content</button>
}
