import { pathToFileURL } from 'node:url'
import mongoose from 'mongoose'
import { loadStorageConfig, loadS3Config } from '../src/config/env.js'
import { getS3Client } from '../src/integrations/aws/s3.client.js'
import { createS3CleanupService } from '../src/integrations/aws/s3.service.js'
import { reconcileFileUpload } from '../src/modules/file/file.cleanup.js'
import { defineFile } from '../src/modules/file/file.model.js'
import { completeUploadParamsSchema } from '../src/modules/file/file.validation.js'
import { runStorageWorker } from './storage-quota-worker.js'

const usage = 'Usage: node --env-file-if-exists=.env scripts/reconcile-upload.js <fileId> [--apply <reviewedObject>] or --apply-quota <fileId>'

async function run(args) {
  if (args.length === 2 && args[0] === '--apply-quota') {
    return runStorageWorker(['--once', args[1]])
  }
  if (args.length === 0 || (args.length === 1 && args[0] === '--help')) {
    console.log(usage)
    return 0
  }

  const [fileId, flag, expectedObject] = args
  if (!completeUploadParamsSchema.safeParse({ id: fileId }).success ||
      (args.length !== 1 && (args.length !== 3 || flag !== '--apply' ||
        expectedObject.length !== 64 || !/^[a-f0-9]{64}$/.test(expectedObject)))) {
    console.error(usage)
    return 1
  }

  let config
  let bucket
  try {
    config = loadStorageConfig()
    bucket = loadS3Config().bucket
  } catch (error) {
    // Config errors contain setting names only.
    console.error(error.message)
    return 1
  }

  let connection
  let client
  try {
    connection = mongoose.createConnection(config.databaseUri, {
      dbName: config.databaseName,
      serverSelectionTimeoutMS: 5000,
      autoCreate: false,
      autoIndex: false,
    })
    await connection.asPromise()
    const files = defineFile(connection)
    client = getS3Client()
    const s3 = createS3CleanupService({ client, bucket })
    const result = await reconcileFileUpload({ files, s3, fileId: fileId.toLowerCase(), expectedObject })
    console.log(JSON.stringify(result))
    return ['preview', 'deleted', 'missing'].includes(result.status) ? 0 : 1
  } catch {
    console.error('Upload reconciliation failed for ' + fileId + '. Keep the file ID and retry or inspect the record.')
    return 1
  } finally {
    client?.destroy()
    await connection?.close().catch(() => {})
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await run(process.argv.slice(2))
  } catch {
    console.error('Upload reconciliation could not finish. Retry or inspect the record.')
    process.exitCode = 1
  }
}
