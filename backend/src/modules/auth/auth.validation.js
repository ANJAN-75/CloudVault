import { z } from 'zod'
import { HttpError } from '../../utils/http-error.js'

const email = z.string().trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)
const password = z.string().max(128)

export const registrationSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email,
  password: password.min(15),
})

export const loginSchema = z.object({
  email,
  password: password.min(1),
})

export function validateCredentials(schema, message) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {})
    if (!result.success) {
      const error = result.error.issues[0].path[0] === 'name' ? 'Enter a name of 1 to 100 characters.' : message
      throw new HttpError(400, error)
    }

    req.body = result.data
    next()
  }
}
