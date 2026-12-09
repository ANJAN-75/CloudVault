import { z } from 'zod'
import { ApiError, apiRequest } from '../../../lib/apiClient.js'

const fileIdSchema = z.string().length(24).regex(/^[a-f0-9]{24}$/i)

const uploadPermissionSchema = z.object({
  fileId: fileIdSchema,
  uploadUrl: z.url({ protocol: /^https$/ }),
  expiresIn: z.int().positive(),
  headers: z.object({
    'Content-Type': z.string().min(1),
    'If-None-Match': z.literal('*'),
  }),
})

const completionSchema = z.object({
  fileId: fileIdSchema,
  status: z.literal('uploaded'),
})

async function postFileRequest(path, { body, signal, schema }) {
  let data
  try {
    data = await apiRequest(path, {
      method: 'POST',
      body,
      signal,
      fallback: 'Unable to reach the file service. Please try again.',
    })
  } catch (error) {
    if (error?.status === 401) globalThis.window?.location.replace('/login')
    throw error
  }

  const result = schema.safeParse(data)
  if (!result.success) throw new ApiError('Unexpected response from the file service. Please try again.')
  return result.data
}

export function requestUploadUrl({ fileName, mimeType, size }, { signal } = {}) {
  return postFileRequest('/api/files/upload-url', {
    body: { fileName, mimeType, size },
    signal,
    schema: uploadPermissionSchema,
  })
}

export async function completeUpload(fileId, { signal } = {}) {
  if (!fileIdSchema.safeParse(fileId).success) throw new ApiError('Enter a valid file ID.', { status: 400 })

  return postFileRequest(`/api/files/${fileId}/complete`, {
    signal,
    schema: completionSchema,
  })
}
