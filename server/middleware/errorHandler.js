function notFoundHandler(req, res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`)
  error.status = 404
  next(error)
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error)
  }

  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500

  if (status >= 500) {
    console.error(error)
  }

  res.status(status).json({
    error: status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : error.message,
  })
}

module.exports = { errorHandler, notFoundHandler }
