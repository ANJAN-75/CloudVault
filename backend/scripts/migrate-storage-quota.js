import { connectDatabase } from '../src/config/database.js'
import { loadStorageConfig } from '../src/config/env.js'
import { createS3Service } from '../src/integrations/aws/s3.service.js'
import { migrateUserStorage } from '../src/modules/file/file.quota-migration.js'
import { logStorageFailure } from '../src/modules/file/file.quota.js'

async function run(args) {
  if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
    console.error('Usage: node --env-file-if-exists=.env scripts/migrate-storage-quota.js [--apply]')
    return 1
  }
  const apply = args[0] === '--apply'
  const config = loadStorageConfig()
  const s3 = createS3Service()
  const stores = await connectDatabase(config, { initialize: false })
  let failed = 0
  try {
    const candidates = stores.users.find({ quotaVersion: { $ne: 1 } }).select('_id').read('primary').lean().cursor()
    for await (const user of candidates) {
      const userId = String(user._id)
      try {
        const result = await migrateUserStorage({ ...stores, s3, userId, apply, defaultStorageLimit: config.defaultStorageLimit })
        console.log(JSON.stringify({ event: 'storage_quota_migration', userId, ...result }))
      } catch {
        failed++
        logStorageFailure('storage_quota_migration_user_failed', { userId })
      }
    }
  } finally {
    await stores.connection.close()
  }
  return failed ? 1 : 0
}

try {
  process.exitCode = await run(process.argv.slice(2))
} catch {
  logStorageFailure('storage_quota_migration_failed')
  process.exitCode = 1
}
