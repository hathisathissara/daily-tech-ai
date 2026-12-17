"use client";

import { startTransition, useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PostStatus } from "@/types/dashboard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

interface CalendarPost {
    _id: string;
    title: string;
    category: string;
    status: PostStatus;
    scheduledAt?: string | null;
    publishedAt?: string | null;
    createdAt: string;
}

export default function CalendarPage() {
    const [posts, setPosts] = useState<CalendarPost[]>([]);
    const [view, setView] = useState<"month" | "week">("month");
    const [editing, setEditing] = useState<CalendarPost | null>(null);
    const [scheduleInput, setScheduleInput] = useState("");
    const [now, setNow] = useState<Date | null>(null);

    const loadPosts = async () => {
        const res = await fetch("/api/content");
        if (res.ok) {
            const data = await res.json();
            startTransition(() => setPosts(data.posts ?? []));
        }
    };

    useEffect(() => {
        startTransition(() => setNow(new Date()));
        loadPosts();
    }, []);

    const visiblePosts = now ? posts.filter((p) => {
        const ref = new Date(p.scheduledAt || p.publishedAt || p.createdAt);
        if (view === "week") {
            const diffDays = Math.abs(
                (ref.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
            );
            return diffDays <= 7;
        }
        return (
            ref.getMonth() === now.getMonth() &&
            ref.getFullYear() === now.getFullYear()
        );
    }) : [];

    const handleSaveSchedule = async () => {
        if (!editing) return;
        await fetch(`/api/content/${editing._id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                scheduledAt: scheduleInput ? new Date(scheduleInput).toISOString() : null,
                status: scheduleInput ? "Scheduled" : "Generated",
            }),
        });
        setEditing(null);
        loadPosts();
    };

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-lg font-semibold text-zinc-100">
                        Content Calendar
                    </h2>
                    <p className="text-xs text-zinc-400">
                        View scheduled, published, and failed posts in Asia/Colombo time
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button
                        size="sm"
                        variant={view === "month" ? "default" : "outline"}
                        onClick={() => setView("month")}
                        className="text-xs"
                    >
                        Monthly
                    </Button>
                    <Button
                        size="sm"
                        variant={view === "week" ? "default" : "outline"}
                        onClick={() => setView("week")}
                        className="text-xs"
                    >
                        Weekly
                    </Button>
                </div>
            </div>

            <Card className="border-zinc-800/80 bg-[#0d0d10]">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm text-zinc-200">
                        <CalendarDays className="h-4 w-4 text-zinc-400" />
                        {view === "month" ? "This Month" : "7-Day Window"} ({visiblePosts.length})
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                    {visiblePosts.length === 0 ? (
                        <p className="text-xs text-zinc-500">
                            No posts found for this period.
                        </p>
                    ) : (
                        visiblePosts.map((post) => {
                            const displayDate = post.scheduledAt || post.publishedAt || post.createdAt;
                            return (
                                <div
                                    key={post._id}
                                    onClick={() => {
                                        setEditing(post);
                                        setScheduleInput(
                                            post.scheduledAt
                                                ? new Date(post.scheduledAt).toISOString().slice(0, 16)
                                                : ""
                                        );
                                    }}
                                    className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3.5 transition-colors hover:border-zinc-700"
                                >
                                    <div className="space-y-1">
                                        <p className="text-sm font-medium text-zinc-100">
                                            {post.title}
                                        </p>
                                        <p className="text-xs text-zinc-400">
                                            {post.category} ·{" "}
                                            {new Date(displayDate).toLocaleString("en-US", {
                                                timeZone: "Asia/Colombo",
                                            })}
                                        </p>
                                    </div>
                                    <StatusBadge status={post.status} />
                                </div>
                            );
                        })
                    )}
                </CardContent>
            </Card>

            <Dialog open={Boolean(editing)} onOpenChange={() => setEditing(null)}>
                <DialogContent className="border-zinc-800 bg-[#0d0d10] text-zinc-100">
                    <DialogHeader>
                        <DialogTitle className="text-sm">Edit Post Schedule</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4">
                        <p className="text-xs text-zinc-400">{editing?.title}</p>
                        <div className="space-y-1.5">
                            <Label className="text-xs text-zinc-300">
                                Scheduled Date &amp; Time
                            </Label>
                            <Input
                                type="datetime-local"
                                value={scheduleInput}
                                onChange={(e) => setScheduleInput(e.target.value)}
                                className="border-zinc-800 bg-zinc-950 text-zinc-100"
                            />
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button variant="ghost" onClick={() => setEditing(null)}>
                                Cancel
                            </Button>
                            <Button
                                onClick={handleSaveSchedule}
                                className="bg-zinc-100 text-zinc-950 hover:bg-white"
                            >
                                Update Schedule
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}