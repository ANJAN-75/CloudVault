import { randomUUID } from 'node:crypto'
import { HttpError } from '../../utils/http-error.js'

const confirmationWindowMs = 24 * 60 * 60 * 1000

function confirmationResult(file) {
  if (!file) throw new HttpError(404, 'File not found.')
  if (file.status === 'uploaded') return { fileId: String(file._id), status: 'uploaded' }
  if (file.status === 'failed') throw new HttpError(422, 'This upload cannot be confirmed.')
  if (file.confirmationDeadlineAt.getTime() <= Date.now()) {
    throw new HttpError(410, 'The upload confirmation window has expired.')
  }
  return null
}

export function createFileService({ files, s3 }) {
  async function requestUpload(userId, { fileName, mimeType, size }) {
    // SigV4 timestamps use whole seconds. Store the same deadline the signer uses.
    const signingDate = new Date(Math.floor(Date.now() / 1000) * 1000)
    const uploadExpiresAt = new Date(signingDate.getTime() + s3.uploadUrlExpiresIn * 1000)
    const confirmationDeadlineAt = new Date(signingDate.getTime() + confirmationWindowMs)
    const objectKey = 'users/' + userId + '/' + randomUUID()

    let file
    try {
      file = await files.create({
        userId,
        originalName: fileName,
        objectKey,
        mimeType,
        size,
        status: 'pending',
        uploadExpiresAt,
        confirmationDeadlineAt,
      })
    } catch {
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
      if (Date.now() >= uploadExpiresAt.getTime()) throw new Error('Upload permission has expired.')

      return {
        fileId: String(file._id),
        uploadUrl: upload.uploadUrl,
        expiresIn: upload.expiresIn,
        headers: upload.headers,
      }
    } catch {
      // Keep the pending record available for reconciliation if this write also fails.
      await files.updateOne({ _id: file._id, userId, status: 'pending' }, { $set: { status: 'failed' } })
        .catch(() => {})
      throw new HttpError(503, 'Could not sign the S3 upload.')
    }
  }

  async function findOwnedFile(filter) {
    try {
      return await files.findOne(filter).read('primary').lean()
    } catch {
      throw new HttpError(503, 'Could not verify upload metadata. Try again later.')
    }
  }

  async function completeUpload(userId, fileId) {
    const filter = { _id: fileId, userId }
    const file = await findOwnedFile(filter)
    const result = confirmationResult(file)
    if (result) return result

    const object = await s3.headObject(file.objectKey)
    if (object.status === 'missing') {
      if (file.uploadExpiresAt.getTime() <= Date.now()) {
        throw new HttpError(410, 'The upload URL has expired.')
      }
      throw new HttpError(409, 'The uploaded object was not found.')
    }
    if (object.status !== 'found') {
      throw new HttpError(503, 'Could not verify the uploaded object. Try again later.')
    }

    const status = object.size === file.size && object.mimeType === file.mimeType ? 'uploaded' : 'failed'
    let update
    try {
      update = await files.updateOne(
        { ...filter, status: 'pending', confirmationDeadlineAt: { $gt: new Date() } },
        { $set: { status } },
      )
    } catch {
      throw new HttpError(503, 'Could not record upload confirmation. Try again later.')
    }

    const current = update.modifiedCount ? { ...file, status } : await findOwnedFile(filter)
    const completed = confirmationResult(current)
    if (completed) return completed
    throw new HttpError(503, 'Could not record upload confirmation. Try again later.')
  }

  return { requestUpload, completeUpload }
}
