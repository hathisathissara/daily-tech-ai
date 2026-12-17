"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"

interface PaginationProps {
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  totalItems?: number
  pageSize?: number
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
}: PaginationProps) {
  if (totalPages <= 1) {
    return totalItems !== undefined ? (
      <p className="text-[11px] text-ink-3">{totalItems} total records</p>
    ) : null
  }

  const rangeStart = totalItems !== undefined && pageSize
    ? (page - 1) * pageSize + 1
    : undefined
  const rangeEnd = totalItems !== undefined && pageSize
    ? Math.min(page * pageSize, totalItems)
    : undefined

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
      <p className="text-[11px] text-ink-3">
        {rangeStart !== undefined && rangeEnd !== undefined
          ? `Showing ${rangeStart}–${rangeEnd} of ${totalItems}`
          : `Page ${page} of ${totalPages}`}
      </p>
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="icon-sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        <span className="px-2 text-xs tabular-nums text-ink-2">
          {page} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}
