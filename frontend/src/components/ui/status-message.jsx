import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/utils'

const tones = {
  info: 'text-vault-muted',
  success: 'text-vault-success',
  error: 'text-vault-error',
}

export function StatusMessage({ tone = 'info', busy, className, children, ...props }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('m-0 flex items-start gap-2 text-sm wrap-anywhere empty:sr-only', tones[tone], className)}
      {...props}
    >
      {children && busy && <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 motion-safe:animate-spin" />}
      {children && tone === 'error' && <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
      {children && tone === 'success' && <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
      {children}
    </p>
  )
}
