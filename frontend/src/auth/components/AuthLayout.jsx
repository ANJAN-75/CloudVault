import Wordmark from '../../components/Wordmark'

export default function AuthLayout({ children }) {
  return (
    <div className="auth-layout vault-grid">
      <header className="auth-site-header">
        <div><Wordmark /></div>
      </header>
      <main className="auth-content">{children}</main>
    </div>
  )
}
