import assert from 'node:assert/strict'
import { File } from 'node:buffer'
import { test } from 'node:test'
import { acceptedFiles, fileSelectionSchema } from '../src/features/files/schemas/file.schema.js'

const maxBytes = 25 * 1024 ** 2

function file(name = 'report.txt', type = 'text/plain', size = 1) {
  return new File([new Uint8Array(size)], name, { type })
}

function rejection(files, expected) {
  const result = fileSelectionSchema.safeParse({ files })
  assert.equal(result.success, false)
  assert.match(result.error.issues[0].message, expected)
}

test('accepts each supported MIME type and retains the original File', () => {
  for (const selected of [
    file(' Report.PDF ', 'application/pdf'),
    file('image.jpg', 'image/jpeg'),
    file('image.JPEG', 'image/jpeg'),
    file('image.png', 'image/png'),
    file(),
  ]) {
    const result = fileSelectionSchema.parse({ files: [selected] })
    assert.equal(result.files[0], selected)
    assert.ok(acceptedFiles.split(',').includes(selected.type))
  }
})

test('enforces exactly one actual file', () => {
  rejection([], /Choose a file/)
  rejection([file(), file()], /one file/)
  rejection([{ name: 'report.txt', type: 'text/plain', size: 1 }], /valid file/)
})

test('accepts 1 byte and exactly 25 MiB and rejects outside that range', () => {
  for (const size of [1, maxBytes]) {
    assert.ok(fileSelectionSchema.safeParse({ files: [file('report.txt', 'text/plain', size)] }).success)
  }
  rejection([file('empty.txt', 'text/plain', 0)], /not empty/)
  rejection([file('large.txt', 'text/plain', maxBytes + 1)], /25 MiB/)
})

test('validates trimmed filename length and rejects blank and reserved names', () => {
  assert.ok(fileSelectionSchema.safeParse({ files: [file(` ${'a'.repeat(251)}.txt `)] }).success)
  rejection([file(`${'a'.repeat(252)}.txt`)], /255 characters/)
  rejection([file('   ')], /with a name/)
  for (const name of ['.', '..']) rejection([file(name)], /valid name/)
})

test('rejects control characters and path separators before trimming', () => {
  for (const name of ['report.txt\n', 'report\0.txt', 'folder/report.txt', 'folder\\report.txt']) {
    rejection([file(name)], /control characters or path separators/)
  }
})

test('rejects missing and unsupported MIME types and mismatched extensions', () => {
  rejection([file('image.png', '')], /PDF, JPG, PNG or TXT/)
  rejection([file('image.gif', 'image/gif')], /PDF, JPG, PNG or TXT/)
  rejection([file('image.png', 'image/jpeg')], /extension must match/)
  rejection([file('report', 'text/plain')], /extension must match/)
})
