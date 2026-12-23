import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex touch-manipulation items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 dark:focus-visible:ring-slate-300",
  {
    variants: {
      variant: {
        default:
          "bg-[#ffa98a] text-slate-950 shadow-xs hover:bg-[#ff9670] lg:bg-[#D9A870] lg:text-slate-950 lg:hover:bg-[#cda062]",
        destructive:
          "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-700",
        outline:
          "border border-[#ffa98a]/45 bg-white text-slate-900 hover:bg-[#ffa98a]/12 lg:border-[#D9A870]/50 lg:hover:bg-[#D9A870]/12 dark:border-[#ffa98a]/35 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-[#ffa98a]/15 dark:lg:border-[#D9A870]/40 dark:lg:hover:bg-[#D9A870]/15",
        secondary:
          "bg-[#ffa98a]/15 text-slate-900 hover:bg-[#ffa98a]/25 lg:bg-[#D9A870]/20 lg:hover:bg-[#D9A870]/30 dark:bg-[#ffa98a]/15 dark:text-slate-100 dark:lg:bg-[#D9A870]/20",
        ghost:
          "text-slate-700 hover:bg-[#ffa98a]/15 hover:text-slate-950 lg:hover:bg-[#D9A870]/15 dark:text-slate-300 dark:hover:bg-[#ffa98a]/15 dark:lg:hover:bg-[#D9A870]/15 dark:hover:text-slate-100",
        link: "text-slate-900 underline-offset-4 hover:underline dark:text-slate-100",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-lg px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
