"use client";

import { useEffect, useState } from "react";
import { Clock, Save, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/dashboard/StatusBadge";

interface JobRow {
    _id: string;
    jobType: string;
    status: string;
    uniqueJobKey: string;
    attempts: number;
    errorMessage?: string;
    createdAt: string;
}

export default function AutomationPage() {
    const [enabled, setEnabled] = useState(false);
    const [automaticPublishing, setAutomaticPublishing] = useState(false);
    const [generationTime, setGenerationTime] = useState("07:00");
    const [publishingTime, setPublishingTime] = useState("08:00");
    const [timezone, setTimezone] = useState("Asia/Colombo");
    const [retryLimit, setRetryLimit] = useState(3);
    const [jobs, setJobs] = useState<JobRow[]>([]);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    const loadData = async () => {
        const res = await fetch("/api/automation/status");
        if (res.ok) {
            const data = await res.json();
            if (data.settings) {
                setEnabled(Boolean(data.settings.enabled));
                setAutomaticPublishing(Boolean(data.settings.automaticPublishing));
                setGenerationTime(data.settings.generationTime || "07:00");
                setPublishingTime(data.settings.publishingTime || "08:00");
                setTimezone(data.settings.timezone || "Asia/Colombo");
                setRetryLimit(data.settings.retryLimit ?? 3);
            }
            setJobs(data.recentJobs ?? []);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setMessage(null);
        const res = await fetch("/api/automation/settings", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                enabled,
                automaticPublishing,
                generationTime,
                publishingTime,
                timezone,
                retryLimit: Number(retryLimit),
            }),
        });
        setMessage(
            res.ok ? "Automation settings saved." : "Failed to save settings."
        );
        await loadData();
        setSaving(false);
    };

    const handleRunPublishNow = async () => {
        if (!confirm("Run the scheduled publishing job right now?")) return;
        const res = await fetch("/api/automation/publish", { method: "POST" });
        const data = await res.json();
        setMessage(
            res.ok
                ? data.reason || "Publishing job executed."
                : data.error || "Publishing failed."
        );
        loadData();
    };

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <Card className="border-zinc-800/80 bg-[#0d0d10]">
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle className="text-base text-zinc-100">
                            Daily Automation Control
                        </CardTitle>
                        <p className="mt-1 text-xs text-zinc-400">
                            07:00 AM generation · 08:00 AM publishing · 08:15 AM recovery (Asia/Colombo)
                        </p>
                    </div>
                    <StatusBadge status={enabled ? "Enabled" : "Disabled"} />
                </CardHeader>
                <CardContent>
                    <form onSubmit={handleSave} className="space-y-5">
                        <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-4">
                            <div>
                                <p className="text-sm font-medium text-zinc-200">
                                    Enable Daily Automation
                                </p>
                                <p className="text-xs text-zinc-500">
                                    Master switch for scheduled AI generation and cron jobs
                                </p>
                            </div>
                            <Switch checked={enabled} onCheckedChange={setEnabled} />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-4">
                            <div>
                                <p className="text-sm font-medium text-zinc-200">
                                    Automatic Facebook Publishing
                                </p>
                                <p className="text-xs text-zinc-500">
                                    Publish scheduled posts automatically at 08:00 AM without manual approval
                                </p>
                            </div>
                            <Switch
                                checked={automaticPublishing}
                                onCheckedChange={setAutomaticPublishing}
                            />
                        </div>

                        <div className="grid gap-4 sm:grid-cols-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs text-zinc-300">Generation Time</Label>
                                <Input
                                    value={generationTime}
                                    onChange={(e) => setGenerationTime(e.target.value)}
                                    className="border-zinc-800 bg-zinc-950 text-zinc-100"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs text-zinc-300">Publishing Time</Label>
                                <Input
                                    value={publishingTime}
                                    onChange={(e) => setPublishingTime(e.target.value)}
                                    className="border-zinc-800 bg-zinc-950 text-zinc-100"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs text-zinc-300">Timezone</Label>
                                <Input
                                    value={timezone}
                                    onChange={(e) => setTimezone(e.target.value)}
                                    className="border-zinc-800 bg-zinc-950 text-zinc-100"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs text-zinc-300">Retry Limit</Label>
                                <Input
                                    type="number"
                                    min={1}
                                    max={10}
                                    value={retryLimit}
                                    onChange={(e) => setRetryLimit(Number(e.target.value))}
                                    className="border-zinc-800 bg-zinc-950 text-zinc-100"
                                />
                            </div>
                        </div>

                        {message && <p className="text-xs text-zinc-300">{message}</p>}

                        <div className="flex flex-wrap gap-2">
                            <Button
                                type="submit"
                                disabled={saving}
                                className="bg-zinc-100 text-zinc-950 hover:bg-white"
                            >
                                <Save className="mr-2 h-4 w-4" />
                                {saving ? "Saving..." : "Save Automation Settings"}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleRunPublishNow}
                                className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                            >
                                <Play className="mr-2 h-4 w-4" />
                                Run Due Publish Job
                            </Button>
                        </div>
                    </form>
                </CardContent>
            </Card>

            <Card className="border-zinc-800/80 bg-[#0d0d10]">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm text-zinc-200">
                        <Clock className="h-4 w-4 text-zinc-400" />
                        Recent Scheduled Job Executions
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    {jobs.length === 0 ? (
                        <p className="text-xs text-zinc-500">No job runs recorded yet.</p>
                    ) : (
                        <div className="space-y-2">
                            {jobs.map((job) => (
                                <div
                                    key={job._id}
                                    className="flex items-center justify-between rounded-lg border border-zinc-800/70 bg-zinc-950/50 p-3 text-xs"
                                >
                                    <div>
                                        <p className="font-mono text-zinc-200">{job.uniqueJobKey}</p>
                                        <p className="text-[11px] text-zinc-500">
                                            Type: {job.jobType} · Attempts: {job.attempts}
                                            {job.errorMessage ? ` · ${job.errorMessage}` : ""}
                                        </p>
                                    </div>
                                    <StatusBadge
                                        status={
                                            job.status === "completed"
                                                ? "Published"
                                                : job.status === "failed"
                                                    ? "Failed"
                                                    : "Publishing"
                                        }
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}