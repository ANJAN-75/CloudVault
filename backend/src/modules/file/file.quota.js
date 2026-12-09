import { HttpError } from '../../utils/http-error.js'

const transactionOptions = { readPreference: 'primary', writeConcern: { w: 'majority' } }

export function quotaTransaction(connection, operation) {
  return connection.transaction(operation, transactionOptions)
}

export async function reserveStorage(users, userId, size, session) {
  const filter = { _id: userId, quotaVersion: 1 }
  const reserved = await users.updateOne({
    ...filter,
    $expr: { $gte: [{ $subtract: ['$storageLimit', { $add: ['$usedStorage', '$reservedStorage'] }] }, size] },
  }, { $inc: { reservedStorage: size } }, { session })
  if (reserved.matchedCount) return

  if (!await users.exists(filter).session(session)) {
    throw new HttpError(503, 'Storage accounting is not ready. Try again later.')
  }
  throw new HttpError(409, 'Insufficient available storage.')
}

export async function adjustStorage(users, userId, { reserved = 0, used = 0 }, session) {
  const filter = { _id: userId, quotaVersion: 1 }
  if (reserved < 0) filter.reservedStorage = { $gte: -reserved }
  if (used < 0) filter.usedStorage = { $gte: -used }
  if (reserved + used > 0) {
    filter.$expr = {
      $lte: [{ $add: ['$reservedStorage', '$usedStorage', reserved + used] }, Number.MAX_SAFE_INTEGER],
    }
  }
  const result = await users.updateOne(filter, {
    $inc: { reservedStorage: reserved, usedStorage: used },
  }, { session })
  if (!result.matchedCount) throw new Error('Storage accounting invariant failed.')
}

export function logStorageFailure(event, { userId, fileId } = {}) {
  console.warn(JSON.stringify({ event, userId, fileId }))
}
