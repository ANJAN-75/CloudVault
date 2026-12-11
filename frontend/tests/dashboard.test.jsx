import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CredentialsForm from '../src/auth/components/CredentialsForm'
import LogoutPage from '../src/auth/pages/LogoutPage'
import AppRoutes from '../src/routes/AppRoutes'

const user = { id: 'test-user', name: 'Asha Rao', email: 'asha@example.test' }
let fetchApi
let replace

beforeEach(() => {
  fetchApi = vi.fn()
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
  expect(fetchApi).toHaveBeenCalledTimes(1)
  expect(fetchApi).toHaveBeenCalledWith('/api/auth/session', expect.objectContaining({ credentials: 'same-origin' }))
})

it('redirects signed-out visitors before rendering the dashboard', async () => {
  fetchApi.mockResolvedValueOnce(Response.json({ error: 'Log in to continue.' }, { status: 401 }))
  openAccount()

  await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'))
  expect(screen.queryByRole('region', { name: 'Your profile' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Choose file' })).toBeNull()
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
