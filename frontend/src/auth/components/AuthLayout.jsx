export default function AuthLayout({ children }) {
  return (
    <div className="auth-layout">
      <header className="site-header">
        <a className="wordmark" href="/">
          <span className="brand-mark" aria-hidden="true">C</span>
          CloudVault
        </a>
      </header>
      <main className="auth-content">{children}</main>
    </div>
  )
}
