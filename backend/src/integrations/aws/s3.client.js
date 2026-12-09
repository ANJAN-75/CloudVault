import { S3Client } from '@aws-sdk/client-s3'
import { loadS3Config } from '../../config/env.js'

let client

export function getS3Client() {
  if (!client) {
    const { region } = loadS3Config()
    // The browser supplies the upload body, so the server cannot precompute its checksum.
    client = new S3Client({ region, requestChecksumCalculation: 'WHEN_REQUIRED' })
  }

  return client
}
