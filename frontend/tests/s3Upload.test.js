import assert from 'node:assert/strict'
import { File } from 'node:buffer'
import { test } from 'node:test'
import { uploadFileToS3 } from '../src/features/files/api/s3Upload.js'

const file = new File(['test bytes'], 'fixture.txt', { type: 'text/plain' })
const permission = {
  uploadUrl: 'https://storage.example.test/fixture?signature=mock',
  headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*', Authorization: 'ignored' },
}

function replaceGlobal(context, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, value })
  context.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else delete globalThis[name]
  })
}

function mockRequests(context) {
  const requests = []
  replaceGlobal(context, 'XMLHttpRequest', class extends EventTarget {
    upload = new EventTarget()
    headers = {}

    constructor() {
      super()
      requests.push(this)
    }

    open(method, url) {
      this.method = method
      this.url = url
    }

    setRequestHeader(name, value) {
      this.headers[name] = value
    }

    send(body) {
      this.body = body
    }

    abort() {
      this.dispatchEvent(new Event('abort'))
    }

    progress(loaded) {
      this.upload.dispatchEvent(Object.assign(new Event('progress'), { loaded }))
    }

    respond(status, responseText = '') {
      this.status = status
      this.responseText = responseText
      this.dispatchEvent(new Event('load'))
    }
  })
  return requests
}

test('sends raw file in a credential-free signed PUT and reports file bytes until S3 responds', async (context) => {
  const requests = mockRequests(context)
  const sent = []
  const transfer = uploadFileToS3(file, permission, { onProgress: (bytes) => sent.push(bytes) })
  const [request] = requests
  assert.equal(request.method, 'PUT')
  assert.equal(request.url, permission.uploadUrl)
  assert.equal(request.body, file)
  assert.equal(request.withCredentials, false)
  assert.deepEqual(request.headers, { 'Content-Type': 'text/plain', 'If-None-Match': '*' })
  assert.ok(request.timeout > 0)

  request.progress(4)
  request.progress(file.size)
  request.respond(200)
  await transfer
  request.progress(file.size)
  assert.deepEqual(sent, [4, file.size])
})

test('reports expiration and object conflicts without returning S3 diagnostics', async (context) => {
  const requests = mockRequests(context)
  const expired = uploadFileToS3(file, permission)
  requests[0].respond(403, '<Error><Code>AccessDenied</Code><Message>Request has expired</Message></Error>')
  await assert.rejects(expired, (error) => !error.uncertain && error.message.startsWith('The upload permission expired.'))

  const conflict = uploadFileToS3(file, permission)
  requests[1].respond(412, '<Error>Unexpected upstream diagnostics</Error>')
  await assert.rejects(conflict, { message: 'Storage reported a conflict. The file may already be present.', uncertain: true })
})

test('reports network interruptions and timeouts as uncertain transfers', async (context) => {
  const requests = mockRequests(context)
  const interrupted = uploadFileToS3(file, permission)
  requests[0].dispatchEvent(new Event('error'))
  await assert.rejects(interrupted, { message: /transfer could not be verified/, uncertain: true })

  const timedOut = uploadFileToS3(file, permission)
  requests[1].dispatchEvent(new Event('timeout'))
  await assert.rejects(timedOut, { message: /transfer timed out/, uncertain: true })
})

test('aborts an active transfer and detaches its progress listener', async (context) => {
  const requests = mockRequests(context)
  const controller = new AbortController()
  let progressCalls = 0
  const transfer = uploadFileToS3(file, permission, { signal: controller.signal, onProgress: () => { progressCalls++ } })
  controller.abort()
  await assert.rejects(transfer, { name: 'AbortError' })
  requests[0].progress(1)
  assert.equal(progressCalls, 0)
  await assert.rejects(uploadFileToS3(file, permission, { signal: controller.signal }), { name: 'AbortError' })
  assert.equal(requests.length, 1)
})

test('rejects unsafe destinations before creating a request', async (context) => {
  replaceGlobal(context, 'location', { origin: 'https://app.example.test' })
  const requests = mockRequests(context)

  for (const uploadUrl of ['http://storage.example.test', 'https://app.example.test/upload', 'https://user@storage.example.test', 'invalid']) {
    await assert.rejects(uploadFileToS3(file, { ...permission, uploadUrl }), /invalid destination/)
  }
  assert.equal(requests.length, 0)
})
