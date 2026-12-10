import { cn } from '../../lib/utils'

export function Input({ className, type = 'text', ...props }) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn('min-h-11 w-full min-w-0 rounded-[var(--vault-control-radius)] border border-solid border-vault-drop-line bg-vault-drop px-3 font-manrope text-base text-foreground transition-colors duration-200 placeholder:text-vault-muted focus-visible:border-vault-blue disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-vault-error', className)}
      {...props}
    />
  )
}
