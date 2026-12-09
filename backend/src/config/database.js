import mongoose from 'mongoose'
import { defineFile } from '../modules/file/file.model.js'
import { defineUser } from '../modules/user/user.model.js'

export async function connectDatabase({ databaseUri, databaseName }) {
  const connection = mongoose.createConnection(databaseUri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 5000,
  })

  try {
    await connection.asPromise()
    const users = defineUser(connection)
    const files = defineFile(connection)
    const sessions = connection.db.collection('auth_sessions')
    const attempts = connection.db.collection('auth_attempts')
    await Promise.all([
      users.init(),
      files.init(),
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ])
    return { connection, users, files, sessions, attempts }
  } catch (error) {
    await connection.close().catch(() => {})
    throw error
  }
}
