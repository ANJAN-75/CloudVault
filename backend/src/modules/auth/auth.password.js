import { createHmac, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import bcrypt from 'bcrypt'

const deriveLegacyKey = promisify(scrypt)
const legacyOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const bcryptCost = 12
const prefix = 'bcrypt-hmac-sha384:'

function passwordInput(password, pepper) {
  // Encode the full password into 64 printable bytes to avoid bcrypt truncation.
  return createHmac('sha384', pepper).update(password).digest('base64')
}

export async function hashPassword(password, pepper) {
  return prefix + await bcrypt.hash(passwordInput(password, pepper), bcryptCost)
}

export async function verifyPassword(password, record, pepper) {
  if (typeof record === 'string' && record.startsWith(prefix)) {
    return bcrypt.compare(passwordInput(password, pepper), record.slice(prefix.length))
  }

  const [salt, hash] = typeof record === 'string' ? record.split(':', 2) : [record?.salt, record?.hash]
  if (typeof salt === 'string' && /^[a-f0-9]{32}$/.test(salt) &&
      typeof hash === 'string' && /^[a-f0-9]{128}$/.test(hash)) {
    const key = await deriveLegacyKey(password, salt, 64, legacyOptions)
    return timingSafeEqual(key, Buffer.from(hash, 'hex'))
  }

  await bcrypt.hash(passwordInput(password, pepper), bcryptCost)
  return false
}
