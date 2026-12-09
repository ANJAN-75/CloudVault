import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { loadS3Config } from '../src/config/env.js'
import { getS3Client } from '../src/integrations/aws/s3.client.js'

const testBucket = 'cloudvault-storage-dev-2026'
const contentType = 'text/plain'
const marker = 'cloudvault-smoke-test-id'
const body = Buffer.from('CloudVault S3 smoke test.\n')
const usage = 'Usage: node --env-file-if-exists=.env scripts/test-s3.js --execute'

function explainAwsFailure(error) {
  const status = error?.$metadata?.httpStatusCode
  if (error?.name === 'CredentialsProviderError' || status === 401 || error?.name === 'ExpiredToken') {
    return 'Check that the AWS credential provider chain has active credentials.'
  }
  if (status === 301 || error?.name === 'AuthorizationHeaderMalformed') {
    return 'Check that AWS_REGION matches the development bucket region.'
  }
  if (status === 403) return 'Access denied. Check the credentials and permissions for the test prefix.'
  if (status === 404) return 'Check that the configured bucket or test object exists.'
  if (status === 409 || status === 412) return 'The conditional request conflicted with an existing write.'
  if (Number.isInteger(status)) return 'S3 returned HTTP ' + status + '.'
  return 'Check network connectivity and AWS configuration.'
}

export async function runS3SmokeTest(args) {
  if (args.length !== 1 || args[0] !== '--execute') {
    console.log(usage)
    return args.length === 0 ? 0 : 1
  }

  let config
  try {
    config = loadS3Config()
  } catch (error) {
    // The config loader reports field names only.
    console.error(error.message)
    return 1
  }

  const { bucket } = config
  if (bucket !== testBucket) {
    console.error('This smoke test requires AWS_S3_BUCKET=' + testBucket + '.')
    return 1
  }

  const testId = randomUUID()
  const key = 'smoke-tests/' + testId + '.txt'
  const object = { Bucket: bucket, Key: key }
  console.log('Test object ' + bucket + '/' + key)

  let client
  let operation = 'S3 client initialization'
  try {
    client = getS3Client()
    operation = 'PutObject'
    const { VersionId: versionId } = await client.send(new PutObjectCommand({
      ...object,
      Body: body,
      ContentLength: body.length,
      ContentType: contentType,
      IfNoneMatch: '*',
      Metadata: { [marker]: testId },
    }))
    if (versionId) console.log('Test object version ' + versionId)

    operation = 'HeadObject'
    const head = await client.send(new HeadObjectCommand(object))
    if (head.ContentLength !== body.length ||
        head.ContentType !== contentType ||
        head.Metadata?.[marker] !== testId) {
      console.error('HeadObject verification failed. The test object metadata did not match.')
      return 1
    }

    console.log('PutObject and HeadObject succeeded. Keep the test key for approved cleanup.')
    return 0
  } catch (error) {
    console.error(operation + ' failed. ' + explainAwsFailure(error))
    return 1
  } finally {
    client?.destroy()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runS3SmokeTest(process.argv.slice(2))
}
