import { Moon, Sun } from 'lucide-react'
import { useContext } from 'react'
import { Button } from '../ui/button.jsx'
import { ThemeContext } from './theme-context.js'

export default function ThemeToggle() {
  const { theme, toggleTheme } = useContext(ThemeContext)
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'

  return (
    <Button variant="outline" className="size-11 px-0" aria-label={label} title={label} onClick={toggleTheme}>
      {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  )
}
