import { sha256 } from '../utils/hash.js'
import { HttpError } from '../utils/http-error.js'

export function requireAppOrigin(origin) {
  return (req, _res, next) => {
    if (req.get('origin') !== origin) throw new HttpError(403, 'Request origin is not allowed.')
    next()
  }
}

export function limitAuthAttempts(attempts) {
  const windowMs = 15 * 60 * 1000
  const maximumAttempts = 15

  return async (req, res, next) => {
    const expiresAt = new Date((Math.floor(Date.now() / windowMs) + 1) * windowMs)
    const id = sha256(req.ip + ':' + expiresAt.getTime())
    const attempt = await attempts.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: 'after' },
    )

    if (attempt.count > maximumAttempts) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000))))
      throw new HttpError(429, 'Too many attempts. Try again later.')
    }

    next()
  }
}

export function requireSession(authService) {
  return async (req, _res, next) => {
    const user = await authService.findSessionUser(req.get('cookie'))
    if (!user) throw new HttpError(401, 'Log in to continue.')

    req.user = user
    next()
  }
}

