import { z } from 'zod'
import { HttpError } from '../../utils/http-error.js'

const maxUploadSize = 25 * 1024 * 1024
const extensionsByMimeType = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'text/plain': ['.txt'],
}

const fileName = z.string()
  .refine((name) => !/[\p{Cc}/\\]/u.test(name), {
    error: 'File names cannot contain control characters or path separators.',
  })
  .trim()
  .min(1)
  .max(255)
  .refine((name) => name !== '.' && name !== '..', { error: 'Enter a valid file name.' })

export const uploadMetadataSchema = z.strictObject({
  fileName,
  mimeType: z.enum(Object.keys(extensionsByMimeType)),
  size: z.number().int().min(1).max(maxUploadSize),
}).refine(({ fileName, mimeType }) => {
  const normalizedName = fileName.toLowerCase()
  return extensionsByMimeType[mimeType].some((extension) => normalizedName.endsWith(extension))
}, {
  path: ['fileName'],
  error: 'File extension must match the declared MIME type.',
})

const fileId = z.string().length(24).regex(/^[a-f0-9]{24}$/i)
const fileCursor = z.templateLiteral([z.iso.datetime({ precision: 3 }), '~', fileId])
const fileListQuery = z.strictObject({ cursor: fileCursor.optional() })

export const completeUploadParamsSchema = z.strictObject({ id: fileId })

export const completeUploadBodySchema = z.strictObject({}).default({})

export function parseFileListCursor(query) {
  const result = fileListQuery.safeParse(query)
  if (!result.success) throw new HttpError(400, 'Enter a valid file list cursor.')
  if (!result.data.cursor) return undefined

  const [createdAt, id] = result.data.cursor.split('~')
  return { createdAt: new Date(createdAt), id }
}

export function validateUploadMetadata(req, _res, next) {
  const result = uploadMetadataSchema.safeParse(req.body)
  if (!result.success) throw new HttpError(400, 'Enter a valid file name, MIME type, and size.')

  req.body = result.data
  next()
}

export function validateUploadConfirmation(req, _res, next) {
  const params = completeUploadParamsSchema.safeParse(req.params)
  if (!params.success) throw new HttpError(400, 'Enter a valid file ID.')
  if (!completeUploadBodySchema.safeParse(req.body).success) {
    throw new HttpError(400, 'Upload confirmation does not accept request fields.')
  }

  req.params = params.data
  next()
}

export function validateFileAction(req, _res, next) {
  const params = completeUploadParamsSchema.safeParse(req.params)
  if (!params.success) throw new HttpError(400, 'Enter a valid file ID.')
  if (!completeUploadBodySchema.safeParse(req.body).success) {
    throw new HttpError(400, 'This file action does not accept request fields.')
  }
  req.params = params.data
  next()
}
