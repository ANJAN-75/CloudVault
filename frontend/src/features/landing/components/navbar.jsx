import { useEffect, useId, useRef, useState } from 'react'
import ThemeToggle from '../../../components/theme/ThemeToggle.jsx'
import { MenuToggle } from './menu-toggle'

export function Navbar({ logo, groups, actions }) {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileMenuId = useId()
  const trigger = useRef(null)

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  function closeWithEscape(event) {
    if (event.key === 'Escape' && mobileOpen) {
      setMobileOpen(false)
      trigger.current.querySelector('button')?.focus()
    }
  }

  return (
    <header className="vault-navbar" data-scrolled={scrolled || mobileOpen} onKeyDown={closeWithEscape}>
      <nav aria-label="Main" className="vault-navbar-inner">
        {logo}
        <div className="vault-nav-links">
          {groups.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}
        </div>
        <div className="vault-nav-controls">
          <div className="vault-nav-actions">{actions}</div>
          <ThemeToggle />
          <div className="vault-nav-trigger" ref={trigger}>
            <MenuToggle open={mobileOpen} aria-controls={mobileMenuId} onClick={() => setMobileOpen(!mobileOpen)} />
          </div>
        </div>
        <div className="vault-mobile-links" id={mobileMenuId} hidden={!mobileOpen}>
          {groups.map(({ href, label }) => (
            <a key={href} href={href} onClick={() => setMobileOpen(false)}>{label}</a>
          ))}
          <div className="vault-mobile-actions">{actions}</div>
        </div>
      </nav>
    </header>
  )
}
