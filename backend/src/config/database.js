import mongoose from 'mongoose'
import { defineUser } from '../modules/user/user.model.js'

export async function connectDatabase({ databaseUri, databaseName }) {
  const connection = mongoose.createConnection(databaseUri, {
    dbName: databaseName,
    serverSelectionTimeoutMS: 5000,
  })

  try {
    await connection.asPromise()
    const users = defineUser(connection)
    const sessions = connection.db.collection('auth_sessions')
    const attempts = connection.db.collection('auth_attempts')
    await Promise.all([
      users.init(),
      sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      attempts.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ])
    return { connection, users, sessions, attempts }
  } catch (error) {
    await connection.close().catch(() => {})
    throw error
  }
}
