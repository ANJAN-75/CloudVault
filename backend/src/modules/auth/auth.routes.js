import { Router } from 'express'
import { requireAppOrigin, limitAuthAttempts, requireSession } from '../../middlewares/auth.middleware.js'
import { createAuthController } from './auth.controller.js'
import { createAuthService } from './auth.service.js'
import { createSessionTokens } from './auth.session.js'
import { loginSchema, registrationSchema, validateCredentials } from './auth.validation.js'

export function createAuthRouter(config, collections) {
  const router = Router()
  const sessionTokens = createSessionTokens(config)
  const authService = createAuthService(collections, sessionTokens, config.passwordPepper)
  const controller = createAuthController(authService, sessionTokens)
  const sameOrigin = requireAppOrigin(config.origin)
  const rateLimit = limitAuthAttempts(collections.attempts)
  const validateRegistration = validateCredentials(registrationSchema, 'Enter a valid email and a password of 15 to 128 characters.')
  const validateLogin = validateCredentials(loginSchema, 'Enter a valid email and password.')

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  router.post('/register', sameOrigin, rateLimit, validateRegistration, controller.register)
  router.post('/login', sameOrigin, rateLimit, validateLogin, controller.login)
  router.post('/logout', sameOrigin, controller.logout)
  router.get('/session', requireSession(authService), controller.session)

  return router
}

