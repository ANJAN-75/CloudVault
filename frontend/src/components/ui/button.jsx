import { Slot, Slottable } from '@radix-ui/react-slot'
import { cva } from 'class-variance-authority'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '../../lib/utils'

const buttonVariants = cva(
  'inline-flex min-h-9 shrink-0 cursor-pointer items-center justify-center gap-2 px-4 text-sm font-medium whitespace-nowrap no-underline transition-colors duration-200 disabled:cursor-default disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        soft: 'rounded-md border-0 bg-primary text-primary-foreground hover:bg-primary/90',
        solid: 'btn-asym border-0 bg-vault-solid text-vault-solid-ink hover:bg-vault-solid-hover',
        outline: 'btn-asym-mirror border border-solid border-vault-outline bg-transparent text-foreground hover:bg-vault-surface',
      },
    },
    defaultVariants: { variant: 'soft' },
  },
)

export function Button({ className, variant, asChild = false, type = 'button', iconRight, children, ...props }) {
  const Component = asChild ? Slot : 'button'
  const icon = iconRight === undefined && variant === 'solid' ? <ArrowUpRight /> : iconRight

  return (
    <Component
      data-slot="button"
      data-variant={variant}
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
    >
      <Slottable>{children}</Slottable>
      {icon && <span aria-hidden="true" className="-ml-1 inline-flex">{icon}</span>}
    </Component>
  )
}
