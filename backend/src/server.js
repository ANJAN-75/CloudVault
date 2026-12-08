import { createApp } from './app.js'
import { connectDatabase } from './config/database.js'
import { loadConfig } from './config/env.js'

async function start() {
  const config = loadConfig()
  const stores = await connectDatabase(config)
  const app = createApp(config, stores)
  const server = app.listen(config.port, () => {
    console.log('CloudVault API listening on port ' + server.address().port)
  })
}

start().catch((error) => {
  console.error('Could not start the CloudVault API:', error.message)
  process.exit(1)
})
