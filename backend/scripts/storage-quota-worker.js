import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { connectDatabase } from '../src/config/database.js'
import { loadStorageConfig } from '../src/config/env.js'
import { getS3Client } from '../src/integrations/aws/s3.client.js'
import { createS3QuotaService } from '../src/integrations/aws/s3.quota.js'
import { processStorageCleanup } from '../src/modules/file/file.quota-cleanup.js'
import { logStorageFailure } from '../src/modules/file/file.quota.js'
import { completeUploadParamsSchema } from '../src/modules/file/file.validation.js'

export async function runStorageWorker(args) {
  const once = args[0] === '--once'
  const fileId = args[1]
  if ((args.length && !once) || args.length > 2 ||
      (fileId && !completeUploadParamsSchema.safeParse({ id: fileId }).success)) {
    console.error('Usage: node --env-file-if-exists=.env scripts/storage-quota-worker.js [--once [FILE_ID]]')
    return 1
  }
  const client = getS3Client()
  const s3 = createS3QuotaService(client)
  let stores
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    stores = await connectDatabase(loadStorageConfig(), { initialize: false })
    do {
      let failed = false
      try {
        for (let count = 0; count < (fileId ? 1 : 25) && !controller.signal.aborted; count++) {
          const result = await processStorageCleanup({ ...stores, s3, fileId })
          if (!result) {
            if (fileId) console.log(JSON.stringify({ event: 'storage_quota_cleanup', fileId, status: 'not-due' }))
            break
          }
          if (result.status === 'deferred') failed = true
          console.log(JSON.stringify({ event: 'storage_quota_cleanup', ...result }))
        }
      } catch {
        failed = true
        logStorageFailure('storage_cleanup_batch_failed')
      }
      if (once) return failed ? 1 : 0
      await wait(15_000, undefined, { signal: controller.signal }).catch((error) => {
        if (error.name !== 'AbortError') throw error
      })
    } while (!controller.signal.aborted)
    return 0
  } finally {
    process.removeListener('SIGINT', stop)
    process.removeListener('SIGTERM', stop)
    client.destroy()
    await stores?.connection.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await runStorageWorker(process.argv.slice(2))
  } catch {
    logStorageFailure('storage_cleanup_worker_failed')
    process.exitCode = 1
  }
}
