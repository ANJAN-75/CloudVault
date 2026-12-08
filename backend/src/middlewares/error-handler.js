import { HttpError } from '../utils/http-error.js'

export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error)
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' })
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' })

  console.error('API request failed', error.name, error.code ?? '')
  res.status(500).json({ error: 'Something went wrong. Please try again.' })
}
