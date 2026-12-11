import { Schema } from 'mongoose'

const fileSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  originalName: { type: String, required: true, trim: true, maxlength: 255 },
  objectKey: { type: String, required: true, unique: true },
  mimeType: {
    type: String,
    required: true,
    enum: ['application/pdf', 'image/jpeg', 'image/png', 'text/plain'],
  },
  size: { type: Number, required: true, min: 1, max: 25 * 1024 * 1024, validate: Number.isInteger },
  status: {
    type: String,
    required: true,
    enum: ['pending', 'uploaded', 'failed', 'cancelled', 'expired', 'deleting', 'deleted'],
  },
  uploadExpiresAt: { type: Date, required: true },
  confirmationDeadlineAt: { type: Date, required: true },
  bucket: { type: String, required() { return Boolean(this.quotaState) } },
  quotaState: { type: String, enum: ['reserved', 'used', 'released'] },
  accountedBytes: {
    type: Number,
    min: 1,
    validate: Number.isSafeInteger,
    required() { return Boolean(this.quotaState) },
  },
  cleanupAt: Date,
  cleanupLeaseUntil: Date,
  cleanupLeaseId: String,
}, { collection: 'files', timestamps: true, versionKey: false })

fileSchema.index({ cleanupAt: 1, _id: 1 }, { partialFilterExpression: { cleanupAt: { $exists: true } } })
fileSchema.index({ userId: 1, status: 1, createdAt: -1, _id: -1 })

export function defineFile(connection) {
  return connection.model('File', fileSchema)
}
