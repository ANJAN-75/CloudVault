import { z } from 'zod'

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

export const completeUploadParamsSchema = z.strictObject({
  id: z.string().length(24).regex(/^[a-f0-9]{24}$/i),
})

export const completeUploadBodySchema = z.strictObject({}).default({})
