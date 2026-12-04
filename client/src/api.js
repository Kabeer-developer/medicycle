const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

export async function authenticatedRequest(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
    },
  })
  const body = await response.json()
  if (!response.ok) {
    throw new Error(body.error || `API request failed with status ${response.status}.`)
  }
  return body
}

export async function getHealth() {
  const response = await fetch(`${API_BASE_URL}/health`)
  const body = await response.json()

  if (!response.ok) {
    throw new Error(body.error || `API request failed with status ${response.status}.`)
  }

  return body
}
