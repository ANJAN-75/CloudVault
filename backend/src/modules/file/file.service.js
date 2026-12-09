import { randomUUID } from 'node:crypto'
import { HttpError } from '../../utils/http-error.js'

const confirmationWindowMs = 24 * 60 * 60 * 1000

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

  return { requestUpload }
}
