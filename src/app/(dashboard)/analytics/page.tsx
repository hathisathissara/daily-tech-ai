"use client";

import { useEffect, useState } from "react";
import { BarChart3, CheckCircle2, AlertTriangle, Percent } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/dashboard/StatCard";

interface AnalyticsData {
    publishedCount: number;
    failedCount: number;
    successRate: number;
    categories: { category: string; count: number }[];
    monthly: { month: string; count: number }[];
}

export default function AnalyticsPage() {
    const [data, setData] = useState<AnalyticsData | null>(null);

    useEffect(() => {
        fetch("/api/analytics")
            .then((res) => res.json())
            .then((d) => setData(d));
    }, []);

    const maxCat = Math.max(
        1,
        ...(data?.categories.map((c) => c.count) ?? [1])
    );

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div>
                <h2 className="text-lg font-semibold text-zinc-100">Analytics</h2>
                <p className="text-xs text-zinc-400">
                    Real publishing performance &amp; category distribution from MongoDB
                </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                <StatCard
                    title="Published Posts"
                    value={data?.publishedCount ?? 0}
                    subtitle="Total delivered to Facebook"
                    icon={CheckCircle2}
                />
                <StatCard
                    title="Publishing Success Rate"
                    value={`${data?.successRate ?? 0}%`}
                    subtitle="Published vs Failed attempts"
                    icon={Percent}
                />
                <StatCard
                    title="Failed Publications"
                    value={data?.failedCount ?? 0}
                    subtitle="Eligible for recovery"
                    icon={AlertTriangle}
                />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
                <Card className="border-zinc-800/80 bg-[#0d0d10]">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-sm text-zinc-200">
                            <BarChart3 className="h-4 w-4 text-zinc-400" />
                            Category Distribution
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {!data || data.categories.length === 0 ? (
                            <p className="text-xs text-zinc-500">No category data yet.</p>
                        ) : (
                            data.categories.map((item) => (
                                <div key={item.category} className="space-y-1">
                                    <div className="flex justify-between text-xs">
                                        <span className="text-zinc-300">{item.category}</span>
                                        <span className="text-zinc-400">{item.count}</span>
                                    </div>
                                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-900">
                                        <div
                                            className="h-full rounded-full bg-zinc-200"
                                            style={{ width: `${(item.count / maxCat) * 100}%` }}
                                        />
                                    </div>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>

                <Card className="border-zinc-800/80 bg-[#0d0d10]">
                    <CardHeader>
                        <CardTitle className="text-sm text-zinc-200">
                            Posts Published Per Month (Asia/Colombo)
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                        {!data || data.monthly.length === 0 ? (
                            <p className="text-xs text-zinc-500">
                                No monthly publishing records yet.
                            </p>
                        ) : (
                            data.monthly.map((m) => (
                                <div
                                    key={m.month}
                                    className="flex items-center justify-between rounded-lg border border-zinc-800/70 bg-zinc-950/50 px-3.5 py-2.5 text-xs"
                                >
                                    <span className="font-mono text-zinc-300">{m.month}</span>
                                    <span className="font-semibold text-zinc-100">
                                        {m.count} posts
                                    </span>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}