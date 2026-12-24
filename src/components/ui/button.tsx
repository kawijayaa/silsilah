import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Slot } from 'radix-ui';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md border text-base font-semibold transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary-hover',
        outline: 'border-input bg-background text-foreground hover:bg-accent',
        destructive: 'border-transparent bg-destructive text-background hover:bg-destructive/90',
        destructiveOutline: 'border-input bg-background text-destructive hover:bg-destructive/10',
        ghost: 'border-transparent text-foreground hover:bg-accent',
        link: 'border-transparent text-link underline-offset-4 hover:underline',
      },
      size: {
        default: 'min-h-11 px-4 py-2',
        lg: 'min-h-13 px-5 py-3',
        icon: 'size-11',
        text: 'min-h-11 px-2',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  Omit<VariantProps<typeof buttonVariants>, 'variant'> & {
    /** `bare` leaves all styling to the class name, for rows and tabs. */
    variant?: VariantProps<typeof buttonVariants>['variant'] | 'bare';
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      className={variant === 'bare' ? className : cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
