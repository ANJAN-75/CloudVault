import { sha256 } from '../../utils/hash.js'
import { HttpError } from '../../utils/http-error.js'
import { hashPassword, verifyPassword } from './auth.password.js'

const majorityWrite = { writeConcern: { w: 'majority' } }

function publicUser(user) {
  return { id: String(user._id), email: user.email }
}

export function createAuthService({ connection, users, sessions }, sessionTokens, passwordPepper) {
  async function register({ name, email, password }) {
    try {
      await users.create({ name, email, password: await hashPassword(password, passwordPepper) })
    } catch (error) {
      if (error.code === 11000) throw new HttpError(409, 'An account already exists for this email.')
      throw error
    }
  }

  async function revokeSession(cookieHeader, options = majorityWrite) {
    const session = sessionTokens.read(cookieHeader)
    if (session) await sessions.deleteOne({ _id: session.hash }, options)
  }

  async function login({ email, password }, cookieHeader) {
    const user = await users.findOne({ email }).select('+password').lean()
    if (!(await verifyPassword(password, user?.password, passwordPepper))) {
      throw new HttpError(401, 'Email or password is incorrect.')
    }

    const { token, expiresAt } = sessionTokens.issue(user._id)
    const newSession = { _id: sha256(token), userId: user._id, expiresAt }

    await connection.transaction(async (session) => {
      await revokeSession(cookieHeader, { session })
      await sessions.insertOne(newSession, { session })
    }, majorityWrite)

    return { user: publicUser(user), token, expiresAt }
  }

  async function findSessionUser(cookieHeader) {
    const token = sessionTokens.read(cookieHeader)
    const session = token && await sessions.findOne(
  {
    _id: token.hash,
    expiresAt: { $gt: new Date() }
  },
  {
    readPreference: "primary"
  }
);
    if (!session || (token.userId && token.userId !== String(session.userId))) return null

    const user = await users.findById(session.userId).select('name email').lean()
    return user && { ...publicUser(user), name: user.name }
  }

  return { register, login, revokeSession, findSessionUser }
}
