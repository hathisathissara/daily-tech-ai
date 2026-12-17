"use client";

import { DailyMetric } from "@/types/dashboard";

interface PerformanceChartProps {
  data: DailyMetric[];
}

export function PerformanceChart({ data }: PerformanceChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-56 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-950/40 px-4 text-center">
        <p className="text-sm font-medium text-zinc-300">
          No publishing metrics recorded yet
        </p>
        <p className="mt-1 max-w-sm text-xs text-zinc-500">
          Real daily publishing and failure metrics from MongoDB will appear here once posts are processed.
        </p>
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.map((d) => d.published + d.failed)
  );

  return (
    <div className="space-y-4">
      <div className="flex h-52 items-end gap-2 pt-4">
        {data.map((item) => {
          const pubHeight = Math.round((item.published / maxVal) * 100);
          const failHeight = Math.round((item.failed / maxVal) * 100);
          return (
            <div
              key={item.date}
              className="group flex flex-1 flex-col items-center gap-2"
            >
              <div className="flex h-40 w-full max-w-[32px] flex-col justify-end gap-0.5 rounded-md bg-zinc-900/60 p-1">
                {item.failed > 0 && (
                  <div
                    style={{ height: `${failHeight}%` }}
                    className="w-full rounded-sm bg-red-500/70 transition-all"
                    title={`Failed: ${item.failed}`}
                  />
                )}
                {item.published > 0 && (
                  <div
                    style={{ height: `${pubHeight}%` }}
                    className="w-full rounded-sm bg-zinc-200 transition-all group-hover:bg-white"
                    title={`Published: ${item.published}`}
                  />
                )}
              </div>
              <span className="text-[11px] text-zinc-500">{item.date}</span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-4 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-zinc-200" />
          Published
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-red-500/70" />
          Failed
        </span>
      </div>
    </div>
  );
}