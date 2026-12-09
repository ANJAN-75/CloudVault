const transferTimeoutMs = 10 * 60 * 1000

function uncertainTransfer(message) {
  return Object.assign(new Error(message), { uncertain: true })
}

function transferError(status, response) {
  if ([400, 403].includes(status) && /<Code>(?:RequestExpired|ExpiredToken)<\/Code>|<Message>Request has expired\b/.test(response)) {
    return new Error('The upload permission expired. Cancel this attempt before requesting a new one.')
  }
  if (status === 409 || status === 412) {
    return uncertainTransfer('Storage reported a conflict. The file may already be present.')
  }
  if (status === 403) return new Error('Storage rejected the upload permission. It may have expired.')
  if (status === 0 || status >= 500) return uncertainTransfer('Storage did not confirm the transfer.')
  return new Error('Storage did not confirm the transfer.')
}

export function uploadFileToS3(file, { uploadUrl, headers }, { signal, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    let url
    try {
      url = new URL(uploadUrl)
    } catch {
      reject(new Error('The upload permission contains an invalid destination.'))
      return
    }
    if (url.protocol !== 'https:' || url.origin === globalThis.location?.origin || url.username || url.password) {
      reject(new Error('The upload permission contains an invalid destination.'))
      return
    }

    const request = new XMLHttpRequest()
    function progress(event) {
      onProgress?.(Math.min(event.loaded, file.size))
    }
    function finish(error) {
      request.upload.removeEventListener('progress', progress)
      for (const [event, listener] of Object.entries(listeners)) request.removeEventListener(event, listener)
      signal?.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve()
    }
    function cancel() {
      request.abort()
      finish(signal.reason ?? new DOMException('Upload cancelled.', 'AbortError'))
    }

    const listeners = {
      load: () => finish(request.status >= 200 && request.status < 300
        ? undefined
        : transferError(request.status, request.responseText)),
      error: () => finish(uncertainTransfer('The connection to storage was interrupted. The transfer could not be verified.')),
      timeout: () => finish(uncertainTransfer('The transfer timed out. The file may already be present in storage.')),
      abort: () => finish(signal?.reason ?? new DOMException('Upload cancelled.', 'AbortError')),
    }

    request.upload.addEventListener('progress', progress)
    for (const [event, listener] of Object.entries(listeners)) request.addEventListener(event, listener)
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      request.open('PUT', url.href)
      request.withCredentials = false
      request.timeout = transferTimeoutMs
      request.setRequestHeader('Content-Type', headers['Content-Type'])
      request.setRequestHeader('If-None-Match', headers['If-None-Match'])
      request.send(file)
    } catch {
      finish(new Error('Could not start the transfer to storage.'))
    }
  })
}
