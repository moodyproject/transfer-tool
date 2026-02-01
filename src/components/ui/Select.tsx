import * as React from "react";

import { cn } from "@/lib/cn";

export type SelectOption = {
  label: string;
  value: string;
};

export type SelectProps = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "children"
> & {
  options: SelectOption[];
  placeholder?: string;
};

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, options, placeholder, value, ...props }, ref) => {
    const placeholderOption = placeholder
      ? [{ label: placeholder, value: "" }, ...options]
      : options;

    return (
      <select
        ref={ref}
        value={value}
        className={cn(
          "h-11 w-full appearance-none rounded-xl border border-zinc-200 bg-white px-3 pr-9 text-sm text-zinc-900 shadow-sm outline-none transition focus:border-zinc-300 focus:ring-2 focus:ring-zinc-400/30 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50",
          "bg-[linear-gradient(45deg,transparent_50%,currentColor_50%),linear-gradient(135deg,currentColor_50%,transparent_50%)] bg-[position:calc(100%-16px)_50%,calc(100%-11px)_50%] bg-[size:5px_5px,5px_5px] bg-no-repeat",
          "text-zinc-600 dark:text-zinc-300",
          className,
        )}
        {...props}
      >
        {placeholderOption.map((o) => (
          <option key={o.value || "__placeholder"} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  },
);

Select.displayName = "Select";
