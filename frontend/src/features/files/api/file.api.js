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

const fileListSchema = z.object({
  files: z.array(z.object({
    id: fileIdSchema,
    name: z.string().min(1),
    mimeType: z.string().min(1),
    size: z.int().positive(),
    createdAt: z.iso.datetime(),
  })),
  nextCursor: z.string().min(1).nullable(),
})

const storageQuotaSchema = z.object({
  totalBytes: z.int().nonnegative(),
  usedBytes: z.int().nonnegative(),
  reservedBytes: z.int().nonnegative(),
  availableBytes: z.int().nonnegative(),
})

async function fileRequest(path, { method = 'POST', body, signal, schema, returnStatus }) {
  let data
  try {
    data = await apiRequest(path, {
      method,
      body,
      signal,
      returnStatus,
      expectJson: Boolean(schema),
      fallback: 'Unable to reach the file service. Please try again.',
    })
  } catch (error) {
    if (error?.status === 401) globalThis.window?.location.replace('/login')
    throw error
  }

  if (!schema) return data
  const result = schema.safeParse(data)
  if (!result.success) throw new ApiError('Unexpected response from the file service. Please try again.')
  return result.data
}

export function listFiles({ cursor, signal } = {}) {
  const path = cursor ? `/api/files?${new URLSearchParams({ cursor })}` : '/api/files'
  return fileRequest(path, { method: 'GET', signal, schema: fileListSchema })
}

export function getStorageQuota({ signal } = {}) {
  return fileRequest('/api/files/quota', { method: 'GET', signal, schema: storageQuotaSchema })
}

export function requestUploadUrl({ fileName, mimeType, size }, { signal } = {}) {
  return fileRequest('/api/files/upload-url', {
    body: { fileName, mimeType, size },
    signal,
    schema: uploadPermissionSchema,
  })
}

function fileActionPath(fileId, action) {
  if (!fileIdSchema.safeParse(fileId).success) throw new ApiError('Enter a valid file ID.', { status: 400 })
  const path = `/api/files/${fileId}`
  return action ? `${path}/${action}` : path
}

export async function completeUpload(fileId, { signal } = {}) {
  const completed = await fileRequest(fileActionPath(fileId, 'complete'), {
    signal,
    schema: completionSchema,
  })
  if (completed.fileId.toLowerCase() !== fileId.toLowerCase()) {
    throw new ApiError('Unexpected response from the file service. Please try again.')
  }
  return completed
}

export async function cancelUpload(fileId, { signal } = {}) {
  return fileRequest(fileActionPath(fileId, 'cancel'), { signal })
}

export async function deleteFile(fileId, { signal } = {}) {
  const status = await fileRequest(fileActionPath(fileId), { method: 'DELETE', signal, returnStatus: true })
  if (status !== 202 && status !== 204) {
    throw new ApiError('Unexpected deletion response. Try deleting the file again.')
  }
  return status
}
