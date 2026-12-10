import { ArrowDown, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../../components/ui/button'

export function Hero({ title, children, primary, secondary, media }) {
  return (
    <section className="vault-hero vault-grid">
      <div className="vault-hero-inner">
        <h1>{title}</h1>
        <p>{children}</p>
        <div className="vault-hero-actions">
          <Button asChild variant="solid" iconRight={<ArrowUpRight />}>
            <Link to={primary.href}>{primary.label}</Link>
          </Button>
          <Button asChild variant="outline" iconRight={<ArrowDown />}>
            <a href={secondary.href}>{secondary.label}</a>
          </Button>
        </div>
        {media}
      </div>
    </section>
  )
}
