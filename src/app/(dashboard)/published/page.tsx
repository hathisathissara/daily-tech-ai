"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Send, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { TableSkeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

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
  const { error: toastError } = useToast();
  const [posts, setPosts] = useState<PublishedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPosts = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/content?status=Published");
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      setPosts(data.posts ?? []);
    } catch {
      setLoadError("Please check your connection and try again.");
      toastError("Could not load published posts");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Defer the initial fetch so state updates happen asynchronously.
    void Promise.resolve().then(loadPosts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Published Posts"
        description="All posts published to your connected Facebook Page."
        actions={
          <Button variant="outline" size="sm" onClick={loadPosts} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      {loading ? (
        <TableSkeleton rows={4} />
      ) : loadError ? (
        <ErrorState
          message="Could not load published posts"
          description={loadError}
          onRetry={loadPosts}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={Send}
          title="Nothing published yet"
          description="Posts will appear here once they are published to your Facebook Page."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {posts.map((post) => (
            <Card key={post._id} className="overflow-hidden">
              <div className="flex flex-col sm:flex-row">
                {post.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={post.imageUrl}
                    alt={post.title}
                    className="aspect-[4/3] w-full object-cover sm:aspect-auto sm:w-36"
                  />
                )}
                <CardContent className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4">
                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-medium uppercase tracking-wide text-ink-3">
                        {post.category}
                      </span>
                      <StatusBadge status="Published" />
                    </div>
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
                      {post.title}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-ink-3">
                      {post.caption}
                    </p>
                  </div>

                  <div className="space-y-1.5 border-t border-line/70 pt-2.5 text-[11px] text-ink-3">
                    <p className="truncate">
                      Published:{" "}
                      <span className="text-ink-2">
                        {post.publishedAt
                          ? new Date(post.publishedAt).toLocaleString("en-US", {
                              timeZone: "Asia/Colombo",
                            })
                          : "—"}
                      </span>
                    </p>
                    <p className="truncate font-mono">
                      FB ID: {post.facebookPostId || "—"}
                    </p>
                    {post.facebookPermalink && (
                      <Button
                        variant="outline"
                        size="xs"
                        nativeButton={false}
                        render={
                          <a
                            href={post.facebookPermalink}
                            target="_blank"
                            rel="noreferrer"
                          />
                        }
                        className="mt-1"
                      >
                        <ExternalLink />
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
