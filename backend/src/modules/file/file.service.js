import { randomUUID } from 'node:crypto'
import { HttpError } from '../../utils/http-error.js'
import { adjustStorage, logStorageFailure, quotaTransaction, readStorageQuota, reserveStorage } from './file.quota.js'

const confirmationWindowMs = 24 * 60 * 60 * 1000
const filePageSize = 20

function confirmationResult(file) {
  if (!file || ['deleting', 'deleted'].includes(file.status)) throw new HttpError(404, 'File not found.')
  if (file.status === 'uploaded') return { fileId: String(file._id), status: 'uploaded' }
  if (file.status === 'failed') throw new HttpError(422, 'This upload cannot be confirmed.')
  if (file.status === 'cancelled') throw new HttpError(409, 'This upload was cancelled.')
  if (file.status === 'expired' || file.confirmationDeadlineAt.getTime() <= Date.now()) {
    throw new HttpError(410, 'The upload confirmation window has expired.')
  }
  return null
}

export function createFileService({ connection, users, files, s3 }) {
  function getQuota(userId) {
    return readStorageQuota(users, userId)
  }

  async function listFiles(userId, cursor) {
    const filter = { userId, status: 'uploaded' }
    if (cursor) {
      filter.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ]
    }

    const records = await files.find(filter)
      .select('_id originalName mimeType size createdAt')
      .sort({ createdAt: -1, _id: -1 })
      .limit(filePageSize + 1)
      .lean()
    const page = records.slice(0, filePageSize)
    const last = page.at(-1)
    return {
      files: page.map(({ _id, originalName, mimeType, size, createdAt }) => ({
        id: String(_id), name: originalName, mimeType, size, createdAt,
      })),
      nextCursor: records.length > filePageSize ? `${last.createdAt.toISOString()}~${last._id}` : null,
    }
  }

  async function requestUpload(userId, { fileName, mimeType, size }) {
    // SigV4 timestamps use whole seconds. Store the same deadline the signer uses.
    const signingDate = new Date(Math.floor(Date.now() / 1000) * 1000)
    const uploadExpiresAt = new Date(signingDate.getTime() + s3.uploadUrlExpiresIn * 1000)
    const confirmationDeadlineAt = new Date(signingDate.getTime() + confirmationWindowMs)
    const objectKey = 'users/' + userId + '/' + randomUUID()

    let file
    try {
      file = await quotaTransaction(connection, async (session) => {
        await reserveStorage(users, userId, size, session)
        const [pending] = await files.create([{
          userId,
          bucket: s3.bucket,
          originalName: fileName,
          objectKey,
          mimeType,
          size,
          status: 'pending',
          uploadExpiresAt,
          confirmationDeadlineAt,
          quotaState: 'reserved',
          accountedBytes: size,
          cleanupAt: confirmationDeadlineAt,
        }], { session })
        return pending
      })
    } catch (error) {
      if (error instanceof HttpError && error.status === 409) throw error
      logStorageFailure('storage_reservation_failed', { userId })
      if (error instanceof HttpError) throw error
      throw new HttpError(503, 'Could not save upload metadata. Try again later.')
    }

    try {
      const upload = await s3.signUpload({
        userId: String(file.userId),
        key: file.objectKey,
        size: file.size,
        mimeType: file.mimeType,
        signingDate,
      })
      const expiresIn = Math.floor((uploadExpiresAt.getTime() - Date.now()) / 1000)
      if (expiresIn <= 0) throw new Error('Upload permission has no usable time remaining.')

      return {
        fileId: String(file._id),
        uploadUrl: upload.uploadUrl,
        expiresIn,
        headers: upload.headers,
      }
    } catch {
      logStorageFailure('storage_upload_signing_failed', { userId, fileId: String(file._id) })
      // No URL reached the controller. A cancelled or expired attempt is settled by the worker.
      try {
        await quotaTransaction(connection, async (session) => {
          const changed = await files.updateOne(
            { _id: file._id, userId, status: 'pending', quotaState: 'reserved' },
            { $set: { status: 'failed', quotaState: 'released' }, $unset: { cleanupAt: 1 } },
            { session },
          )
          if (changed.modifiedCount) await adjustStorage(users, userId, { reserved: -size }, session)
        })
      } catch {
        logStorageFailure('storage_release_after_signing_failed', { userId, fileId: String(file._id) })
      }
      throw new HttpError(503, 'Could not sign the S3 upload.')
    }
  }

  async function findOwnedFile(filter) {
    try {
      return await files.findOne(filter).read('primary').lean()
    } catch {
      logStorageFailure('storage_file_lookup_failed', { userId: filter.userId, fileId: String(filter._id) })
      throw new HttpError(503, 'Could not verify upload metadata. Try again later.')
    }
  }

  async function completeUpload(userId, fileId) {
    const filter = { _id: fileId, userId }
    const file = await findOwnedFile(filter)
    const result = confirmationResult(file)
    if (result) return result
    if (file.quotaState !== 'reserved' || !file.bucket || !Number.isSafeInteger(file.accountedBytes) ||
        file.accountedBytes < 1) {
      throw new HttpError(503, 'Storage accounting is not ready. Try again later.')
    }

    const object = await s3.headObject(file.objectKey, file.bucket)
    if (object.status === 'missing') {
      if (file.uploadExpiresAt.getTime() <= Date.now()) {
        throw new HttpError(410, 'The upload URL has expired.')
      }
      throw new HttpError(409, 'The uploaded object was not found.')
    }
    if (object.status !== 'found') {
      logStorageFailure('storage_confirmation_head_unavailable', { userId, fileId })
      throw new HttpError(503, 'Could not verify the uploaded object. Try again later.')
    }

    const status = object.size === file.size && object.mimeType === file.mimeType ? 'uploaded' : 'failed'
    const actual = Number.isSafeInteger(object.size) ? object.size : 0
    const accountedBytes = status === 'uploaded' ? actual : Math.max(file.accountedBytes, actual)
    let changed
    try {
      changed = await quotaTransaction(connection, async (session) => {
        const update = status === 'uploaded'
          ? {
            $set: { status, quotaState: 'used', accountedBytes },
            $unset: { cleanupAt: 1, cleanupLeaseId: 1, cleanupLeaseUntil: 1 },
          }
          : { $set: { status, accountedBytes, cleanupAt: new Date() } }
        const written = await files.updateOne(
          {
            ...filter,
            status: 'pending',
            quotaState: 'reserved',
            accountedBytes: file.accountedBytes,
            confirmationDeadlineAt: { $gt: new Date() },
          },
          update,
          { session },
        )
        if (!written.modifiedCount) return false
        const deltas = status === 'uploaded'
          ? { reserved: -file.accountedBytes, used: accountedBytes }
          : { reserved: accountedBytes - file.accountedBytes }
        await adjustStorage(users, userId, deltas, session)
        return true
      })
    } catch {
      logStorageFailure('storage_confirmation_commit_failed', { userId, fileId })
      throw new HttpError(503, 'Could not record upload confirmation. Try again later.')
    }

    const current = changed ? { ...file, status } : await findOwnedFile(filter)
    const completed = confirmationResult(current)
    if (completed) return completed
    throw new HttpError(503, 'Could not record upload confirmation. Try again later.')
  }

  async function requestCleanup(userId, fileId, action) {
    const filter = { _id: fileId, userId }
    const cancellation = action === 'cancel'
    const active = cancellation ? 'pending' : 'uploaded'
    const queued = cancellation ? 'cancelled' : 'deleting'
    const quotaState = cancellation ? 'reserved' : 'used'

    try {
      const result = await files.updateOne(
        { ...filter, status: active, quotaState },
        { $set: { status: queued, cleanupAt: new Date() } },
        { writeConcern: { w: 'majority' } },
      )
      if (result.modifiedCount) return 202
    } catch {
      logStorageFailure('storage_cleanup_request_failed', { userId, fileId })
      throw new HttpError(503, 'Could not schedule file cleanup. Try again later.')
    }

    const file = await findOwnedFile(filter)
    if (!file) throw new HttpError(404, 'File not found.')
    if (!file.quotaState) throw new HttpError(503, 'Storage accounting is not ready. Try again later.')
    if (cancellation && ['cancelled', 'failed', 'expired'].includes(file.status)) {
      return file.quotaState === 'released' ? 204 : 202
    }
    if (!cancellation && file.status === 'deleting') return 202
    if (!cancellation && file.status === 'deleted') return 204
    throw new HttpError(409, cancellation ? 'This upload cannot be cancelled.' : 'This file cannot be deleted.')
  }

  return { getQuota, listFiles, requestUpload, completeUpload, requestCleanup }
}
