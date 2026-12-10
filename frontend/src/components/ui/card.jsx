import { cn } from '../../lib/utils'

export function Card({ as = 'div', className, ...props }) {
  const Component = as
  return <Component data-slot="card" className={cn('card-chai relative flex min-w-0 flex-col', className)} {...props} />
}
