import { cn } from '../../../lib/utils'

export function SectionHead({ title, children, id, className }) {
  return (
    <div className={cn('mb-5 sm:mb-7', className)}>
      <h2 id={id} className="text-2xl font-medium sm:text-[30px]">{title}</h2>
      <p className="mt-2 text-neutral-600 sm:text-lg dark:text-neutral-400">{children}</p>
    </div>
  )
}
