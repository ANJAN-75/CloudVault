import { Router } from 'express'
import { requireAppOrigin, requireSession } from '../../middlewares/auth.middleware.js'
import { HttpError } from '../../utils/http-error.js'
import { createFileController } from './file.controller.js'
import { createFileService } from './file.service.js'
import { validateFileAction, validateUploadConfirmation, validateUploadMetadata } from './file.validation.js'

const requestWindowMs = 15 * 60 * 1000

function limitFileRequests(attempts, { counter, maximum, errorMessage }) {
  return async (req, res, next) => {
    const now = Date.now()
    const windowEnd = (Math.floor(now / requestWindowMs) + 1) * requestWindowMs
    const expiresAt = new Date(windowEnd)
    const id = counter + ':' + req.user.id + ':' + windowEnd
    const attempt = await attempts.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: 'after' },
    )
    if (attempt.count > maximum) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((windowEnd - Date.now()) / 1000))))
      throw new HttpError(429, errorMessage)
    }
    next()
  }
}

export function createFileRouter(config, { connection, users, files, attempts }, { authService, s3, parseJson }) {
  const router = Router()
  const controller = createFileController(createFileService({ connection, users, files, s3 }))
  const sameOrigin = requireAppOrigin(config.origin)
  const signedIn = requireSession(authService)
  const limitUpload = limitFileRequests(attempts, {
    counter: 'file-upload',
    maximum: 10,
    errorMessage: 'Too many upload requests. Try again later.',
  })
  const limitConfirmation = limitFileRequests(attempts, {
    counter: 'file-confirmation',
    maximum: 30,
    errorMessage: 'Too many upload confirmations. Try again later.',
  })
  const limitCleanup = limitFileRequests(attempts, {
    counter: 'file-cleanup',
    maximum: 30,
    errorMessage: 'Too many file cleanup requests. Try again later.',
  })

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  router.get('/', signedIn, controller.listFiles)
  router.get('/quota', signedIn, controller.getQuota)
  router.post(
    '/upload-url',
    sameOrigin,
    signedIn,
    limitUpload,
    parseJson,
    validateUploadMetadata,
    controller.requestUpload,
  )
  router.post(
    '/:id/complete',
    sameOrigin,
    signedIn,
    limitConfirmation,
    parseJson,
    validateUploadConfirmation,
    controller.completeUpload,
  )
  router.post('/:id/cancel', sameOrigin, signedIn, limitCleanup, parseJson, validateFileAction, controller.cancelUpload)
  router.delete('/:id', sameOrigin, signedIn, limitCleanup, parseJson, validateFileAction, controller.deleteFile)
  router.use((error, _req, _res, next) => {
    // Express decodes route parameters before the validation middleware runs.
    if (error instanceof URIError && error.status === 400) {
      return next(new HttpError(400, 'Enter a valid file ID.'))
    }
    next(error)
  })

  return router
}
