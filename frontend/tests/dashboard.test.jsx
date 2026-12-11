import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CredentialsForm from '../src/auth/components/CredentialsForm'
import LogoutPage from '../src/auth/pages/LogoutPage'
import AppRoutes from '../src/routes/AppRoutes'

const user = { id: 'test-user', name: 'Asha Rao', email: 'asha@example.test' }
const emptyFiles = { files: [], nextCursor: null }
const firstFile = {
  id: '0123456789abcdef01234567', name: 'Project brief.pdf', mimeType: 'application/pdf',
  size: 2048, createdAt: '2026-12-11T10:00:00.000Z',
}
let fetchApi
let replace

beforeEach(() => {
  fetchApi = vi.fn(async (path) => {
    if (path === '/api/files') return Response.json(emptyFiles)
    throw new Error(`Unexpected dashboard test request: ${path}`)
  })
  replace = vi.fn()
  const browser = window
  vi.stubGlobal('fetch', fetchApi)
  vi.stubGlobal('window', new Proxy(browser, {
    get(target, property) {
      if (property === 'location') return { origin: browser.location.origin, replace }
      return Reflect.get(target, property, target)
    },
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function openAccount() {
  return render(<MemoryRouter initialEntries={['/account']}><AppRoutes /></MemoryRouter>)
}

it('opens the dashboard after successful login', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ user: { id: user.id, email: user.email } }))
  const browser = userEvent.setup()
  render(<CredentialsForm />)
  await browser.type(screen.getByLabelText('Email address'), user.email)
  await browser.type(screen.getByLabelText('Password', { selector: 'input' }), 'isolated-test-password')
  await browser.click(screen.getByRole('button', { name: 'Log in' }))

  expect(fetchApi).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ method: 'POST' }))
  expect(replace).toHaveBeenCalledWith('/account')
})

it('restores the account session and shows the profile and workspace sections', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
  openAccount()

  expect(await screen.findByRole('heading', { name: 'Welcome, Asha' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'CloudVault' }).getAttribute('href')).toBe('/')
  expect(screen.getByText(user.name)).toBeTruthy()
  expect(screen.getByText(user.email)).toBeTruthy()
  expect(screen.getByText('AR')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'File upload' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'My files' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Storage overview' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Choose file' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Log out' }).getAttribute('href')).toBe('/logout')
  expect(await screen.findByText('No uploaded files yet.')).toBeTruthy()
  expect(fetchApi).toHaveBeenCalledTimes(2)
  expect(fetchApi).toHaveBeenCalledWith('/api/auth/session', expect.objectContaining({ credentials: 'same-origin' }))
})

it('redirects signed-out visitors before rendering the dashboard', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ error: 'Log in to continue.' }, { status: 401 }))
  openAccount()

  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'))
  expect(screen.queryByRole('region', { name: 'Your profile' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Choose file' })).toBeNull()
  expect(fetchApi).toHaveBeenCalledTimes(1)
})

it('loads file metadata and appends the next page using the cursor', async () => {
  let respond
  const pending = new Promise((resolve) => { respond = resolve })
  const cursor = `${firstFile.createdAt}~${firstFile.id}`
  const nextFile = { ...firstFile, id: '1123456789abcdef01234567', name: 'Earlier file.pdf' }
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
    .mockReturnValueOnce(pending)
    .mockResolvedValueOnce(Response.json({ files: [nextFile], nextCursor: null }))
  const browser = userEvent.setup()
  openAccount()

  expect(await screen.findByText('Loading your files…')).toBeTruthy()
  respond(Response.json({ files: [firstFile], nextCursor: cursor }))
  expect(await screen.findByText(firstFile.name)).toBeTruthy()
  expect(screen.getByText('PDF')).toBeTruthy()
  expect(screen.getByText('2 KiB')).toBeTruthy()
  expect(screen.getByText('Date added').nextElementSibling.firstElementChild.dateTime).toBe(firstFile.createdAt)
  expect(screen.getByText('1 file shown')).toBeTruthy()
  await browser.click(screen.getByRole('button', { name: 'Load more' }))

  expect(await screen.findByText(nextFile.name)).toBeTruthy()
  expect(screen.getByText(firstFile.name)).toBeTruthy()
  expect(screen.getByText('2 files shown')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull()
  expect(fetchApi).toHaveBeenLastCalledWith(`/api/files?${new URLSearchParams({ cursor })}`, expect.objectContaining({ method: 'GET' }))
})

it('shows a file list error and retries without affecting the account session', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ user }))
    .mockResolvedValueOnce(Response.json({ error: 'File list is unavailable.' }, { status: 503 }))
  const browser = userEvent.setup()
  openAccount()

  expect(await screen.findByText('File list is unavailable.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Choose file' })).toBeTruthy()
  await browser.click(screen.getByRole('button', { name: 'Retry file list' }))
  expect(await screen.findByText('No uploaded files yet.')).toBeTruthy()
  expect(fetchApi.mock.calls.map(([path]) => path)).toEqual(['/api/auth/session', '/api/files', '/api/files'])
})

it('lets the user retry a temporary session failure', async () => {
  fetchApi.mockRejectedValueOnce(new Error('Network error')).mockResolvedValueOnce(Response.json({ user }))
  const browser = userEvent.setup()
  openAccount()

  expect(await screen.findByRole('alert')).toBeTruthy()
  await browser.click(screen.getByRole('button', { name: 'Retry session check' }))

  expect(await screen.findByRole('heading', { name: 'Welcome, Asha' })).toBeTruthy()
})

it('keeps the existing logout confirmation and post-logout redirect', async () => {
  fetchApi.mockResolvedValueOnce(new Response(null, { status: 204 }))
  const browser = userEvent.setup()
  render(<LogoutPage />)
  await browser.click(screen.getByRole('button', { name: 'Log out' }))

  expect(fetchApi).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST' }))
  expect(replace).toHaveBeenCalledWith('/login?loggedOut=1')
})
