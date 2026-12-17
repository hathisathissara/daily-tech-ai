"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { Button } from "@/components/ui/button";

interface PublishedPost {
    _id: string;
    title: string;
    caption: string;
    category: string;
    imageUrl?: string;
    publishedAt?: string;
    facebookPostId?: string;
    facebookPermalink?: string;
}

export default function PublishedPostsPage() {
    const [posts, setPosts] = useState<PublishedPost[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetch("/api/content?status=Published")
            .then((res) => res.json())
            .then((data) => {
                setPosts(data.posts ?? []);
                setLoading(false);
            });
    }, []);

    return (
        <div className="mx-auto max-w-6xl space-y-6">
            <div>
                <h2 className="text-lg font-semibold text-zinc-100">Published Posts</h2>
                <p className="text-xs text-zinc-400">
                    All posts published to your connected Facebook Page
                </p>
            </div>

            {loading ? (
                <p className="text-xs text-zinc-400">Loading published posts...</p>
            ) : posts.length === 0 ? (
                <Card className="border-zinc-800/80 bg-[#0d0d10]">
                    <CardContent className="p-8 text-center text-xs text-zinc-500">
                        No posts have been published to Facebook yet.
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {posts.map((post) => (
                        <Card
                            key={post._id}
                            className="overflow-hidden border-zinc-800/80 bg-[#0d0d10]"
                        >
                            <div className="flex flex-col sm:flex-row">
                                {post.imageUrl && (
                                    <img
                                        src={post.imageUrl}
                                        alt={post.title}
                                        className="aspect-[4/5] w-full object-cover sm:w-40"
                                    />
                                )}
                                <CardContent className="flex flex-1 flex-col justify-between space-y-3 p-4">
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[11px] text-zinc-400">
                                                {post.category}
                                            </span>
                                            <StatusBadge status="Published" />
                                        </div>
                                        <h3 className="text-sm font-semibold text-zinc-100">
                                            {post.title}
                                        </h3>
                                        <p className="line-clamp-3 text-xs text-zinc-400">
                                            {post.caption}
                                        </p>
                                    </div>

                                    <div className="space-y-2 border-t border-zinc-800/70 pt-2.5 text-[11px] text-zinc-500">
                                        <p>
                                            Published:{" "}
                                            {post.publishedAt
                                                ? new Date(post.publishedAt).toLocaleString("en-US", {
                                                    timeZone: "Asia/Colombo",
                                                })
                                                : "—"}
                                        </p>
                                        <p className="truncate font-mono">
                                            FB ID: {post.facebookPostId || "—"}
                                        </p>
                                        {post.facebookPermalink && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                nativeButton={false}
                                                render={
                                                    <a
                                                        href={post.facebookPermalink}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                    />
                                                }
                                                className="h-7 border-zinc-700 bg-zinc-900 text-xs text-zinc-200"
                                            >
                                                <ExternalLink className="mr-1.5 h-3 w-3" />
                                                Open on Facebook
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}