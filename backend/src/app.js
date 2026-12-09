import express from 'express'
import { errorHandler } from './middlewares/error-handler.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'

export function createApp(config, stores) {
  const app = express()
  app.disable('x-powered-by')
  if (config.trustProxy) app.set('trust proxy', config.trustProxy)
  app.use(express.json({ limit: '4kb' }))
  app.use('/api/auth', createAuthRouter(config, stores))
  app.use(errorHandler)

  return app
}
