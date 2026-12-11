import { UserRound } from 'lucide-react'
import { Card } from '../../../components/ui/card'

export default function UserProfile({ name, email }) {
  const words = name ? name.split(/\s+/u) : []
  const initials = [words[0], words.length > 1 ? words.at(-1) : '']
    .map((word) => Array.from(word ?? '')[0] ?? '')
    .join('')
    .toLocaleUpperCase()

  return (
    <Card as="section" className="dashboard-profile" aria-label="Your profile">
      <span aria-hidden="true" className="dashboard-avatar">
        {initials || <UserRound size={22} />}
      </span>
      <div className="min-w-0 wrap-anywhere">
        {name && <p className="m-0 font-montserrat font-semibold">{name}</p>}
        <p className="m-0 text-sm text-vault-muted">{email}</p>
      </div>
    </Card>
  )
}
