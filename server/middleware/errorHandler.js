const { nodeEnv } = require('../config/env')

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
    : error.code === 'LIMIT_FILE_SIZE'
      ? 413
      : ['CastError', 'ValidationError'].includes(error.name)
        ? 400
        : 500

  if (status >= 500) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'request_failed',
      requestId: req.requestId,
      error: nodeEnv === 'production' ? error.name : error.message,
      ...(nodeEnv === 'production' ? {} : { stack: error.stack }),
    }))
  }

  const sensitiveClientError = ['CastError', 'ValidationError', 'MulterError'].includes(error.name)
  let message = error.message
  if (nodeEnv === 'production') {
    if (status >= 500) message = 'Internal server error'
    else if (status === 404) message = 'Not found.'
    else if (sensitiveClientError) message = 'Invalid request data.'
  }
  const response = { error: message }
  if (status >= 500 && nodeEnv === 'production' && req.requestId) {
    response.requestId = req.requestId
  }

  res.status(status).json(response)
}

module.exports = { errorHandler, notFoundHandler }
