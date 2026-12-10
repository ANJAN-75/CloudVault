import { Card } from '../../components/ui/card'
import CredentialsForm from '../components/CredentialsForm'

export default function RegisterPage() {
  return (
    <Card as="section" className="auth-card">
      <h1>Create an account</h1>
      <CredentialsForm registration />
      <p className="auth-footer">Already have an account? <a href="/login">Log in</a></p>
    </Card>
  )
}
