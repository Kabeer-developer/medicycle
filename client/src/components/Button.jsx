export function Button({ variant = 'secondary', type = 'button', className = '', ...props }) {
  return <button type={type} className={`mc-button mc-button--${variant} ${className}`.trim()} {...props} />
}
