import mongoose from 'mongoose'
import { defineFile } from '../modules/file/file.model.js'
import { defineUser } from '../modules/user/user.model.js'

export async function connectDatabase({ databaseUri, databaseName, defaultStorageLimit }, { initialize = true } = {}) {
  const connection = mongoose.createConnection(databaseUri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 5000,
    ...(!initialize && { autoCreate: false, autoIndex: false }),
  })

  try {
    await connection.asPromise()
    const users = defineUser(connection, defaultStorageLimit)
    const files = defineFile(connection)
    const sessions = connection.db.collection('auth_sessions')
    const attempts = connection.db.collection('auth_attempts')
    if (initialize) {
      await Promise.all([
        users.init(),
        files.init(),
        sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      ])
    }
    return { connection, users, files, sessions, attempts }
  } catch (error) {
    await connection.close().catch(() => {})
    throw error
  }
}
