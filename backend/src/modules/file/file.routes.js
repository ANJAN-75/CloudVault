import { Router } from 'express'
import { requireAppOrigin, requireSession } from '../../middlewares/auth.middleware.js'
import { HttpError } from '../../utils/http-error.js'
import { createFileController } from './file.controller.js'
import { createFileService } from './file.service.js'
import { validateUploadMetadata } from './file.validation.js'

const uploadWindowMs = 15 * 60 * 1000
const maximumUploadRequests = 10

function limitUploadRequests(attempts) {
  return async (req, res, next) => {
    const now = Date.now()
    const windowEnd = (Math.floor(now / uploadWindowMs) + 1) * uploadWindowMs
    const expiresAt = new Date(windowEnd)
    const id = 'file-upload:' + req.user.id + ':' + windowEnd
    const attempt = await attempts.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: 'after' },
    )
    if (attempt.count > maximumUploadRequests) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((windowEnd - Date.now()) / 1000))))
      throw new HttpError(429, 'Too many upload requests. Try again later.')
    }
    next()
  }
}

export function createFileRouter(config, { files, attempts }, { authService, s3, parseJson }) {
  const router = Router()
  const controller = createFileController(createFileService({ files, s3 }))

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.post(
    '/upload-url',
    requireAppOrigin(config.origin),
    requireSession(authService),
    limitUploadRequests(attempts),
    parseJson,
    validateUploadMetadata,
    controller.requestUpload,
  )

  return router
}
