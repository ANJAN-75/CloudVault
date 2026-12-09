import { z } from 'zod'

export const defaultStorageLimitBytes = 1024 ** 3

const secret = z.string().refine((value) => Buffer.byteLength(value) >= 32, {
  error: 'must contain at least 32 bytes',
})

const storageSchema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/\S+$/),
  MONGODB_DATABASE: z.string().trim().min(1).default('cloudvault'),
  DEFAULT_STORAGE_LIMIT_BYTES: z.string().regex(/^\d+$/).transform(Number)
    .pipe(z.int().nonnegative()).default(defaultStorageLimitBytes),
})

const schema = storageSchema.extend({
  APP_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:5173'),
  PORT: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(0).max(65535)).default(3000),
  JWT_SECRET: secret,
  PASSWORD_PEPPER: secret,
  TRUST_PROXY: z.string().optional(),
  NODE_ENV: z.string().optional(),
})

const s3Schema = z.object({
  AWS_REGION: z.string().trim().regex(/^[a-z]{2}(?:-[a-z0-9]+)+-\d+$/),
  AWS_S3_BUCKET: z.string().trim()
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)
    .refine((value) => !value.includes('..') && !/^\d+\.\d+\.\d+\.\d+$/.test(value)),
})

function parseEnvironment(schema, environment) {
  const result = schema.safeParse(environment)
  if (!result.success) {
    const fields = result.error.issues.map(({ path }) => path.join('.'))
    throw new Error('Invalid or missing backend environment settings: ' + [...new Set(fields)].join(', '))
  }

  return result.data
}

export function loadS3Config(environment = process.env) {
  const { AWS_REGION: region, AWS_S3_BUCKET: bucket } = parseEnvironment(s3Schema, environment)
  return { region, bucket }
}

function storageConfig(values) {
  return {
    databaseUri: values.MONGODB_URI,
    databaseName: values.MONGODB_DATABASE,
    defaultStorageLimit: values.DEFAULT_STORAGE_LIMIT_BYTES,
  }
}

export function loadStorageConfig(environment = process.env) {
  return storageConfig(parseEnvironment(storageSchema, environment))
}

export function loadConfig(environment = process.env) {
  const values = parseEnvironment(schema, environment)
  const origin = new URL(values.APP_ORIGIN).origin
  const secureCookies = values.NODE_ENV === 'production'
  if (secureCookies && !origin.startsWith('https://')) throw new Error('APP_ORIGIN must use HTTPS in production.')

  return {
    ...storageConfig(values),
    origin,
    port: values.PORT,
    jwtSecret: values.JWT_SECRET,
    passwordPepper: values.PASSWORD_PEPPER,
    trustProxy: values.TRUST_PROXY,
    secureCookies,
  }
}
