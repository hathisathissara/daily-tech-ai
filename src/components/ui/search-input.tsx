"use client"

import { Search, X } from "lucide-react"
import { cn } from "@/lib/utils"

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  disabled?: boolean
  "aria-label"?: string
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  className,
  disabled,
  "aria-label": ariaLabel = "Search",
}: SearchInputProps) {
  return (
    <div className={cn("relative w-full", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        className="h-9 w-full rounded-[10px] border border-line bg-surface-2/70 pr-9 pl-9 text-xs text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink-3 hover:border-brand/35 focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20 focus-visible:shadow-[0_0_20px_-12px_rgba(22,119,255,0.9)] disabled:opacity-50 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}
