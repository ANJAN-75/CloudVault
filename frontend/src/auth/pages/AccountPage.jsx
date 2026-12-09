import SessionGate from '../components/SessionGate'

export default function AccountPage() {
  return (
    <SessionGate>
      {(user) => (
        <section className="account-card">
          <h1>Your account</h1>
          <p>Signed in as <strong>{user.email}</strong>.</p>
          <div className="account-actions">
            <a href="/files/upload">Upload a file</a>
            <a className="action-button" href="/logout">Log out <span aria-hidden="true">↗</span></a>
          </div>
        </section>
      )}
    </SessionGate>
  )
}
