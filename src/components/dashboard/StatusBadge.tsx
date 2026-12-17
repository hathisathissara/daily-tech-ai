import { cn } from "@/lib/utils";

type Variant =
  | "Operational"
  | "Not Configured"
  | "Disconnected"
  | "Error"
  | "Disabled"
  | "Published"
  | "Scheduled"
  | "Generated"
  | "Publishing"
  | "Draft"
  | "Failed"
  | "Enabled";

const variantStyles: Record<Variant, string> = {
  Operational: "border-emerald-500/20 bg-emerald-500/10 text-emerald-400",
  Published: "border-emerald-500/20 bg-emerald-500/10 text-emerald-400",
  Enabled: "border-emerald-500/20 bg-emerald-500/10 text-emerald-400",
  Scheduled: "border-sky-500/20 bg-sky-500/10 text-sky-400",
  Publishing: "border-amber-500/20 bg-amber-500/10 text-amber-400",
  Generated: "border-zinc-700 bg-zinc-800/80 text-zinc-200",
  Draft: "border-zinc-800 bg-zinc-900 text-zinc-400",
  "Not Configured": "border-amber-500/20 bg-amber-500/10 text-amber-400",
  Disconnected: "border-zinc-700 bg-zinc-900 text-zinc-400",
  Disabled: "border-zinc-800 bg-zinc-900 text-zinc-500",
  Error: "border-red-500/20 bg-red-500/10 text-red-400",
  Failed: "border-red-500/20 bg-red-500/10 text-red-400",
};

interface StatusBadgeProps {
  status: Variant;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight",
        variantStyles[status] ?? "border-zinc-800 bg-zinc-900 text-zinc-400",
        className
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {status}
    </span>
  );
}