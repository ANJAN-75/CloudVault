import { S3Client } from '@aws-sdk/client-s3'

export function createS3Client({ region }) {
  // The browser supplies the body, so the server cannot precompute its checksum.
  return new S3Client({ region, requestChecksumCalculation: 'WHEN_REQUIRED' })
}
