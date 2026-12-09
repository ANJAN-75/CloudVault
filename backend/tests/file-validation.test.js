import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  completeUploadBodySchema,
  completeUploadParamsSchema,
  uploadMetadataSchema,
} from '../src/modules/file/file.validation.js'

const pdf = { fileName: 'report.pdf', mimeType: 'application/pdf', size: 200 }
const id = '507f1f77bcf86cd799439011'

test('accepts approved extensions and trims the name while preserving its case', () => {
  for (const [fileName, mimeType] of [
    ['  Report.PDF  ', 'application/pdf'],
    ['photo.jpg', 'image/jpeg'],
    ['photo.JPEG', 'image/jpeg'],
    ['image.png', 'image/png'],
    ['notes.txt', 'text/plain'],
  ]) {
    assert.deepEqual(uploadMetadataSchema.parse({ ...pdf, fileName, mimeType }), {
      ...pdf, fileName: fileName.trim(), mimeType,
    })
  }
})

test('rejects invalid file names and mismatched or unsupported declared types', () => {
  for (const fileName of [
    '', '   ', '.', '..', '../report.pdf', 'folder\\report.pdf', '\nreport.pdf',
    'report.pdf\u0000', 'report\u0085.pdf', 'report', 'report.pdf.exe', 'photo.png',
    'a'.repeat(252) + '.pdf',
  ]) {
    assert.equal(uploadMetadataSchema.safeParse({ ...pdf, fileName }).success, false)
  }
  assert.equal(uploadMetadataSchema.safeParse({ ...pdf, fileName: 'a'.repeat(251) + '.pdf' }).success, true)

  for (const mimeType of ['', 'image/png', 'application/octet-stream', 'application/pdf; charset=utf-8']) {
    assert.equal(uploadMetadataSchema.safeParse({ ...pdf, mimeType }).success, false)
  }
})

test('requires all upload metadata and an integer size within the byte limits', () => {
  for (const size of [1, 26_214_400]) {
    assert.equal(uploadMetadataSchema.safeParse({ ...pdf, size }).success, true)
  }
  for (const size of [0, -1, 1.5, '200', 26_214_401, Infinity, NaN]) {
    assert.equal(uploadMetadataSchema.safeParse({ ...pdf, size }).success, false)
  }
  for (const field of Object.keys(pdf)) {
    const incomplete = { ...pdf }
    delete incomplete[field]
    assert.equal(uploadMetadataSchema.safeParse(incomplete).success, false)
  }
})

test('rejects ownership, object keys, statuses, and other unexpected fields', () => {
  for (const [field, value] of [
    ['owner', id], ['userId', id], ['objectKey', 'users/example'], ['status', 'uploaded'],
    ['status', 'pending'], ['content', 'file bytes'], ['anythingElse', true],
  ]) {
    assert.equal(uploadMetadataSchema.safeParse({ ...pdf, [field]: value }).success, false)
    assert.equal(completeUploadBodySchema.safeParse({ [field]: value }).success, false)
    assert.equal(completeUploadParamsSchema.safeParse({ id, [field]: value }).success, false)
  }
})

test('validates the confirmation route ID and allows an absent or empty body', () => {
  assert.deepEqual(completeUploadParamsSchema.parse({ id }), { id })
  assert.equal(completeUploadParamsSchema.safeParse({ id: id.toUpperCase() }).success, true)
  for (const invalid of [
    undefined, 42, '', 'g' + id.slice(1), id.slice(1), id + 'f', id + '\n', id.slice(1) + '\n', ' ' + id,
  ]) {
    assert.equal(completeUploadParamsSchema.safeParse({ id: invalid }).success, false)
  }
  assert.deepEqual(completeUploadBodySchema.parse(undefined), {})
  assert.deepEqual(completeUploadBodySchema.parse({}), {})
  for (const body of [null, [], '']) {
    assert.equal(completeUploadBodySchema.safeParse(body).success, false)
  }
})
