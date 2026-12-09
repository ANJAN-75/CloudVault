import { cva } from 'class-variance-authority'
import { cn } from '../../lib/utils'

const buttonVariants = cva(
  'inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-md px-4 text-sm font-semibold transition-colors disabled:cursor-default disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'border-0 bg-vault-cream text-vault-ink enabled:hover:bg-vault-white',
        outline: 'border border-solid border-vault-line bg-transparent text-vault-text enabled:hover:bg-vault-raised',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export function Button({ className, variant, type = 'button', ...props }) {
  return <button data-slot="button" type={type} className={cn(buttonVariants({ variant }), className)} {...props} />
}
