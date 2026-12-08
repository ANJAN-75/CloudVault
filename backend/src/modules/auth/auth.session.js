import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { sha256 } from '../../utils/hash.js'

const sessionDuration = 7 * 24 * 60 * 60
const jwtAlgorithm = 'HS256'
const jwtContext = { issuer: 'cloudvault', audience: 'cloudvault-web' }

export function createSessionTokens({ jwtSecret, secureCookies }) {
  const cookieName = secureCookies ? '__Host-cloudvault_session' : 'cloudvault_session'
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/' }

  function issue(userId) {
    const issuedAt = Math.floor(Date.now() / 1000)
    const token = jwt.sign({ iat: issuedAt }, jwtSecret, {
      ...jwtContext,
      algorithm: jwtAlgorithm,
      subject: String(userId),
      jwtid: randomUUID(),
      expiresIn: sessionDuration,
    })
    return { token, expiresAt: new Date((issuedAt + sessionDuration) * 1000) }
  }

  function read(cookieHeader = '') {
    const cookies = cookieHeader.split(';')
    const session = cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(cookieName + '='))
    const token = session?.slice(cookieName.length + 1)
    if (!token || token.length > 2048) return null

    // Existing opaque sessions can finish their original lifetime.
    if (/^[a-f0-9]{64}$/.test(token)) return { hash: sha256(token) }

    try {
      const claims = jwt.verify(token, jwtSecret, { ...jwtContext, algorithms: [jwtAlgorithm] })
      if (typeof claims.sub !== 'string' || typeof claims.jti !== 'string' || !Number.isInteger(claims.exp)) {
        return null
      }
      return { hash: sha256(token), userId: claims.sub }
    } catch {
      return null
    }
  }

  return { cookieName, cookieOptions, issue, read }
}
