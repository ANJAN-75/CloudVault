import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ThemeProvider from '../src/components/theme/ThemeProvider.jsx'
import ThemeToggle from '../src/components/theme/ThemeToggle.jsx'

const root = document.documentElement

beforeEach(() => {
  root.dataset.theme = 'dark'
  root.classList.add('dark')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.removeItem('chaiui-theme')
  delete root.dataset.theme
  root.removeAttribute('data-theme-switching')
  root.classList.remove('dark')
})

function showToggle() {
  return render(<ThemeProvider><ThemeToggle /></ThemeProvider>)
}

it('switches themes with the keyboard and persists the choice', async () => {
  const browser = userEvent.setup()
  showToggle()

  await browser.tab()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Switch to light mode' }))
  await browser.keyboard('{Enter}')
  expect(root.dataset.theme).toBe('light')
  expect(root.classList.contains('dark')).toBe(false)
  expect(localStorage.getItem('chaiui-theme')).toBe('light')

  await browser.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
  expect(root.dataset.theme).toBe('dark')
  expect(root.classList.contains('dark')).toBe(true)
  expect(localStorage.getItem('chaiui-theme')).toBe('dark')
})

it('uses the theme selected on the root before React loads', () => {
  root.dataset.theme = 'light'
  root.classList.remove('dark')
  showToggle()

  expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeTruthy()
})

it('applies the latest preference when the browser restores a cached page', () => {
  showToggle()
  localStorage.setItem('chaiui-theme', 'light')
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }))

  expect(root.dataset.theme).toBe('light')
  expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeTruthy()
})

it('switches the current page even if preference storage is blocked', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage blocked') })
  const browser = userEvent.setup()
  showToggle()

  await browser.click(screen.getByRole('button', { name: 'Switch to light mode' }))
  expect(root.dataset.theme).toBe('light')
  expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeTruthy()
})
