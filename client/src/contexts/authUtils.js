function initializeAuth() {
  const storedToken = localStorage.getItem('accessToken')
  const storedRefreshToken = localStorage.getItem('refreshToken')
  const storedUser = localStorage.getItem('user')

  if (storedToken && storedRefreshToken && storedUser) {
    return {
      token: storedToken,
      refreshToken: storedRefreshToken,
      user: JSON.parse(storedUser),
    }
  }

  return {
    token: null,
    refreshToken: null,
    user: null,
  }
}

export { initializeAuth }
