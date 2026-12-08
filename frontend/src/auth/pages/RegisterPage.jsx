import CredentialsForm from '../components/CredentialsForm'

export default function RegisterPage() {
  return (
    <section className="account-card">
      <h1>Create an account</h1>
      <CredentialsForm registration />
      <p>Already have an account? <a href="/login">Log in</a></p>
    </section>
  )
}
