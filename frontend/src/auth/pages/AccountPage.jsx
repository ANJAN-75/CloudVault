import { Button } from '../../components/ui/button'
import { Card } from '../../components/ui/card'
import SessionGate from '../components/SessionGate'

export default function AccountPage() {
  return (
    <SessionGate>
      {(user) => (
        <Card as="section" className="auth-card">
          <h1>Your account</h1>
          <p className="auth-copy">Signed in as <strong>{user.email}</strong>.</p>
          <div className="auth-actions">
            <Button asChild variant="solid" className="min-h-11"><a href="/files/upload">Upload a file</a></Button>
            <Button asChild variant="outline" className="min-h-11"><a href="/logout">Log out</a></Button>
          </div>
        </Card>
      )}
    </SessionGate>
  )
}
