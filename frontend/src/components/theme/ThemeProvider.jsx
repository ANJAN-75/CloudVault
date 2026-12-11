import { useEffect, useState } from 'react'
import { ThemeContext } from './theme-context.js'

function applyTheme(theme) {
  const root = document.documentElement
  if (!root.hasAttribute('data-theme-switching')) {
    root.setAttribute('data-theme-switching', '')
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => root.removeAttribute('data-theme-switching')))
  }
  root.dataset.theme = theme
  root.classList.toggle('dark', theme === 'dark')
}

export default function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => (
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  ))

  useEffect(() => {
    function restoreAfterNavigation(event) {
      if (!event.persisted) return
      try {
        const savedTheme = localStorage.getItem('chaiui-theme')
        if (savedTheme !== 'light' && savedTheme !== 'dark') return
        applyTheme(savedTheme)
        setTheme(savedTheme)
      } catch {
        // Keep the current theme when storage is unavailable.
      }
    }

    window.addEventListener('pageshow', restoreAfterNavigation)
    return () => window.removeEventListener('pageshow', restoreAfterNavigation)
  }, [])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    setTheme(next)

    try {
      localStorage.setItem('chaiui-theme', next)
    } catch {
      // The theme still works for this page when storage is unavailable.
    }
  }

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>
}
