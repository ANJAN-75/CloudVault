import { Cloud } from 'lucide-react'

export default function Wordmark() {
  return (
    <a className="vault-wordmark" href="/">
      <span className="vault-brand-mark"><Cloud size={18} aria-hidden="true" /></span>
      CloudVault
    </a>
  )
}
