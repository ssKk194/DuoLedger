import * as React from "react";
import { cn } from "@/lib/utils";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        className={cn(
          "flex h-10 w-full rounded-xl border border-slate-200/90 bg-white px-3 py-1 text-base shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] transition-all file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffa98a]/45 focus-visible:border-[#ffa98a] lg:focus-visible:ring-[#D9A870]/45 lg:focus-visible:border-[#D9A870] disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:text-sm dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
