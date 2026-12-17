"use client";

import { startTransition, useEffect, useState } from "react";
import { ScrollText, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

interface LogEntry {
    _id: string;
    action: string;
    description: string;
    status: "success" | "warning" | "error" | "info";
    metadata?: Record<string, unknown>;
    createdAt: string;
}

const statusColor: Record<LogEntry["status"], string> = {
    success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    warning: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    error: "border-red-500/30 bg-red-500/10 text-red-400",
    info: "border-zinc-700 bg-zinc-900 text-zinc-300",
};

export default function ActivityLogsPage() {
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [filter, setFilter] = useState<string>("all");
    const [loading, setLoading] = useState(true);

    const loadLogs = async () => {
        startTransition(() => setLoading(true));
        const res = await fetch("/api/dashboard/activity");
        if (res.ok) {
            const data = await res.json();
            startTransition(() => setLogs(data.logs ?? []));
        }
        startTransition(() => setLoading(false));
    };

    useEffect(() => {
        loadLogs();
    }, []);

    const filtered =
        filter === "all" ? logs : logs.filter((l) => l.status === filter);

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                    <h2 className="text-lg font-semibold text-zinc-100">Activity Logs</h2>
                    <p className="text-xs text-zinc-400">
                        Audit trail for authentication, AI generation, Cloudflare images, Cloudinary, and Meta publishing
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <Select
                        value={filter}
                        onValueChange={(value) => setFilter(value ?? "all")}
                    >
                        <SelectTrigger className="w-36 border-zinc-800 bg-zinc-950 text-xs text-zinc-200">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-zinc-800 bg-[#0d0d10] text-zinc-200">
                            <SelectItem value="all">All Statuses</SelectItem>
                            <SelectItem value="success">Success</SelectItem>
                            <SelectItem value="info">Info</SelectItem>
                            <SelectItem value="warning">Warning</SelectItem>
                            <SelectItem value="error">Error</SelectItem>
                        </SelectContent>
                    </Select>

                    <Button
                        variant="outline"
                        size="sm"
                        onClick={loadLogs}
                        className="border-zinc-700 bg-zinc-900 text-xs text-zinc-200"
                    >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        Refresh
                    </Button>
                </div>
            </div>

            <Card className="border-zinc-800/80 bg-[#0d0d10]">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm text-zinc-200">
                        <ScrollText className="h-4 w-4 text-zinc-400" />
                        Recent Events ({filtered.length})
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <p className="text-xs text-zinc-400">Loading activity logs...</p>
                    ) : filtered.length === 0 ? (
                        <p className="text-xs text-zinc-500">No activity logs found.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {filtered.map((log) => (
                                <div
                                    key={log._id}
                                    className="flex flex-col justify-between gap-2 rounded-lg border border-zinc-800/70 bg-zinc-950/50 p-3 sm:flex-row sm:items-center"
                                >
                                    <div className="space-y-1">
                                        <div className="flex items-center gap-2">
                                            <Badge
                                                variant="outline"
                                                className={`text-[10px] uppercase ${statusColor[log.status]}`}
                                            >
                                                {log.status}
                                            </Badge>
                                            <span className="font-mono text-xs font-medium text-zinc-200">
                                                {log.action}
                                            </span>
                                        </div>
                                        <p className="text-xs text-zinc-400">{log.description}</p>
                                    </div>
                                    <span className="shrink-0 text-[11px] text-zinc-500">
                                        {new Date(log.createdAt).toLocaleString("en-US", {
                                            timeZone: "Asia/Colombo",
                                        })}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}