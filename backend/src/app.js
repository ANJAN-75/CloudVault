import express from 'express'
import { errorHandler } from './middlewares/error-handler.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'
import { createAuthService } from './modules/auth/auth.service.js'
import { createSessionTokens } from './modules/auth/auth.session.js'
import { createFileRouter } from './modules/file/file.routes.js'

export function createApp(config, stores, { s3 } = {}) {
  const app = express()
  const sessionTokens = createSessionTokens(config)
  const authService = createAuthService(stores, sessionTokens, config.passwordPepper)
  const parseJson = express.json({ limit: '4kb' })
  app.disable('x-powered-by')
  if (config.trustProxy) app.set('trust proxy', config.trustProxy)
  if (s3) app.use('/api/files', createFileRouter(config, stores, { authService, s3, parseJson }))
  app.use(parseJson)
  app.use('/api/auth', createAuthRouter(config, { attempts: stores.attempts, authService, sessionTokens }))
  app.use(errorHandler)

  return app
}
