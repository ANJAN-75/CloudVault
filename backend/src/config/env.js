import { z } from 'zod'

const secret = z.string().refine((value) => Buffer.byteLength(value) >= 32, {
  error: 'must contain at least 32 bytes',
})

const schema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/\S+$/),
  MONGODB_DATABASE: z.string().trim().min(1).default('cloudvault'),
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:5173'),
  PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(0).max(65535)).default(3000),
  JWT_SECRET: secret,
  PASSWORD_PEPPER: secret,
  TRUST_PROXY: z.string().optional(),
  NODE_ENV: z.string().optional(),
})

export function loadConfig(environment = process.env) {
  const result = schema.safeParse(environment)
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join('.'))
    throw new Error('Invalid or missing backend environment settings: ' + [...new Set(fields)].join(', '))
  }

  const values = result.data
  const origin = new URL(values.APP_ORIGIN).origin
  const secureCookies = values.NODE_ENV === 'production'
  if (secureCookies && !origin.startsWith('https://')) throw new Error('APP_ORIGIN must use HTTPS in production.')

  return {
    databaseUri: values.MONGODB_URI,
    databaseName: values.MONGODB_DATABASE,
    origin,
    port: values.PORT,
    jwtSecret: values.JWT_SECRET,
    passwordPepper: values.PASSWORD_PEPPER,
    trustProxy: values.TRUST_PROXY,
    secureCookies,
  }
}
