import { Schema } from 'mongoose'
import { defaultStorageLimitBytes } from '../../config/env.js'

export function defineUser(connection, defaultStorageLimit = defaultStorageLimitBytes) {
  const bytes = { type: Number, required: true, min: 0, validate: Number.isSafeInteger }
  const userSchema = new Schema({
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    storageLimit: { ...bytes, default: defaultStorageLimit },
    usedStorage: { ...bytes, default: 0 },
    reservedStorage: { ...bytes, default: 0 },
    quotaVersion: { type: Number, default: 1 },
  }, { versionKey: false })
  return connection.model('User', userSchema)
}
