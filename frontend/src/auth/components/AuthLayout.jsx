import Wordmark from '../../components/Wordmark'
import ThemeToggle from '../../components/theme/ThemeToggle.jsx'

export default function AuthLayout({ children }) {
  return (
    <div className="auth-layout vault-grid">
      <header className="auth-site-header">
        <div>
          <Wordmark />
          <ThemeToggle />
        </div>
      </header>
      <main className="auth-content">{children}</main>
    </div>
  )
}
