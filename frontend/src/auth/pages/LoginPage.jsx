import CredentialsForm from '../components/CredentialsForm'

export default function LoginPage() {
  const query = new URLSearchParams(window.location.search)

  return (
    <section className="account-card">
      <h1>Log in</h1>
      {query.has('registered') && <p role="status">Account created. Log in to continue.</p>}
      {query.has('loggedOut') && <p role="status">You are logged out.</p>}
      <CredentialsForm />
      <p>New to CloudVault? <a href="/register">Create an account</a></p>
    </section>
  )
}
