import { apiRequest } from '../lib/apiClient.js'

export function authRequest(path, { body, signal } = {}) {
  return apiRequest('/api/auth/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    body,
    signal,
    fallback: 'Unable to reach the authentication service. Please try again.',
  })
}
