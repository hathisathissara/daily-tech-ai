import type { DailyMetric } from "@/types/dashboard"
import { ChartNoAxesCombined } from "lucide-react"
import { EmptyState } from "@/components/ui/empty-state"

interface PerformanceChartProps {
  data: DailyMetric[]
}

const chart = {
  width: 640,
  height: 190,
  left: 30,
  right: 12,
  top: 12,
  bottom: 154,
}

function getPoints(values: number[], maxValue: number) {
  const plotWidth = chart.width - chart.left - chart.right
  const plotHeight = chart.bottom - chart.top

  return values.map((value, index) => ({
    x:
      chart.left +
      (values.length === 1 ? plotWidth / 2 : (index * plotWidth) / (values.length - 1)),
    y: chart.bottom - (value / maxValue) * plotHeight,
  }))
}

function createLinePath(points: { x: number; y: number }[]) {
  if (points.length === 0) return ""
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`

  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`
    const previous = points[index - 1]
    const distance = point.x - previous.x
    return `${path} C ${previous.x + distance / 3} ${previous.y}, ${point.x - distance / 3} ${point.y}, ${point.x} ${point.y}`
  }, "")
}

function createAreaPath(points: { x: number; y: number }[], linePath: string) {
  if (points.length === 0) return ""
  const first = points[0]
  const last = points[points.length - 1]
  return `${linePath} L ${last.x} ${chart.bottom} L ${first.x} ${chart.bottom} Z`
}

export function PerformanceChart({ data }: PerformanceChartProps) {
  if (!data || data.length === 0) {
    return (
      <EmptyState
        compact
        icon={ChartNoAxesCombined}
        title="No publishing metrics yet"
        description="Daily publishing and failure activity will appear here once posts are processed."
      />
    )
  }

  const maxValue = Math.max(2, ...data.map((item) => item.published + item.failed))
  const middleTick = Math.ceil(maxValue / 2)
  const publishedPoints = getPoints(
    data.map((item) => item.published),
    maxValue
  )
  const failedPoints = getPoints(
    data.map((item) => item.failed),
    maxValue
  )
  const publishedPath = createLinePath(publishedPoints)
  const failedPath = createLinePath(failedPoints)
  const publishedArea = createAreaPath(publishedPoints, publishedPath)

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        role="img"
        aria-label="Published and failed posts over the last seven days"
        className="h-52 w-full overflow-visible"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="published-area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#1677ff" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#1677ff" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[chart.top, chart.top + (chart.bottom - chart.top) / 2, chart.bottom].map(
          (y, index) => (
            <g key={y}>
              <line
                x1={chart.left}
                x2={chart.width - chart.right}
                y1={y}
                y2={y}
                className="stroke-line/70"
                strokeDasharray={index === 2 ? undefined : "3 5"}
              />
              <text
                x={chart.left - 10}
                y={y + 3}
                textAnchor="end"
                className="fill-ink-3 text-[10px]"
              >
                {index === 0 ? maxValue : index === 1 ? middleTick : 0}
              </text>
            </g>
          )
        )}
        {publishedArea && (
          <path d={publishedArea} fill="url(#published-area)" />
        )}
        {publishedPath && (
          <path
            d={publishedPath}
            fill="none"
            className="stroke-bright"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ filter: "drop-shadow(0 0 5px rgb(0 212 255 / 0.8))" }}
          />
        )}
        {failedPath && (
          <path
            d={failedPath}
            fill="none"
            className="stroke-danger"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ filter: "drop-shadow(0 0 4px rgb(239 68 68 / 0.65))" }}
          />
        )}
        {data.map((item, index) => (
          <g key={item.date}>
            <circle
              cx={publishedPoints[index].x}
              cy={publishedPoints[index].y}
              r="3.5"
              className="fill-bright stroke-surface"
              strokeWidth="2"
              aria-label={`${item.date}: ${item.published} published`}
            />
            {item.failed > 0 && (
              <circle
                cx={failedPoints[index].x}
                cy={failedPoints[index].y}
                r="3.5"
                className="fill-danger stroke-surface"
                strokeWidth="2"
                aria-label={`${item.date}: ${item.failed} failed`}
              />
            )}
            <text
              x={publishedPoints[index].x}
              y={chart.height - 8}
              textAnchor="middle"
              className="fill-ink-3 text-[10px]"
            >
              {item.date}
            </text>
          </g>
        ))}
      </svg>
      <div className="flex items-center gap-4 border-t border-line/70 pt-3 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-gradient-to-r from-brand to-bright shadow-[0_0_8px_-1px_rgba(0,212,255,0.8)]" />
          Published
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-danger" />
          Failed
        </span>
      </div>
    </div>
  )
}
