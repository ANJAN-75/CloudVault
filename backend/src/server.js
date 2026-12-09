import { createApp } from './app.js'
import { connectDatabase } from './config/database.js'
import { loadConfig } from './config/env.js'
import { createS3Service } from './integrations/aws/s3.service.js'

async function start() {
  const config = loadConfig()
  const s3 = createS3Service()
  const stores = await connectDatabase(config)
  const app = createApp(config, stores, { s3 })
  const server = app.listen(config.port, () => {
    console.log('CloudVault API listening on port ' + server.address().port)
  })
}

start().catch((error) => {
  console.error('Could not start the CloudVault API:', error.message)
  process.exit(1)
})
