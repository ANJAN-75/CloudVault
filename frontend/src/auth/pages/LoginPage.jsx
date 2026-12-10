import { Card } from '../../components/ui/card'
import { StatusMessage } from '../../components/ui/status-message'
import CredentialsForm from '../components/CredentialsForm'

export default function LoginPage() {
  const query = new URLSearchParams(window.location.search)

  return (
    <Card as="section" className="auth-card">
      <h1>Log in</h1>
      {query.has('registered') && <StatusMessage tone="success">Account created. Log in to continue.</StatusMessage>}
      {query.has('loggedOut') && <StatusMessage>You are logged out.</StatusMessage>}
      <CredentialsForm />
      <p className="auth-footer">New to CloudVault? <a href="/register">Create an account</a></p>
    </Card>
  )
}
