"use client";

import { useEffect, useState } from "react";
import {
  Sparkles,
  RefreshCw,
  Trash2,
  Eye,
  Pencil,
  ExternalLink,
  Send,
  Loader2,
  FileQuestion,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PostStatus } from "@/types/dashboard";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

interface PostItem {
  _id: string;
  title: string;
  topic: string;
  caption: string;
  hashtags?: string[];
  category: string;
  imageUrl?: string;
  imagePrompt?: string;
  sourceUrls: string[];
  status: PostStatus;
  scheduledAt?: string | null;
  facebookPostId?: string;
  facebookPermalink?: string;
  createdAt: string;
}

export default function ContentPage() {
  const { success, error: toastError } = useToast();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCaption, setEditCaption] = useState("");
  const [editHashtags, setEditHashtags] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PostItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [publishTarget, setPublishTarget] = useState<PostItem | null>(null);
  const [publishing, setPublishing] = useState(false);

  const loadPosts = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/content");
      if (res.ok) {
        const data = await res.json();
        setPosts(data.posts ?? []);
      } else {
        setLoadError("Posts could not be loaded.");
        toastError("Could not load posts", "Please refresh and try again.");
      }
    } catch {
      setLoadError("Network error. Check your connection.");
      toastError("Could not load posts", "Network error. Check your connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(loadPosts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    setNotice(null);
    try {
      const res = await fetch("/api/content/generate", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        toastError(
          "Generation incomplete",
          data.imageWarning
            ? `Today's post text was saved, but the daily image is not ready: ${data.imageWarning}`
            : data.error || "Failed to generate post."
        );
      } else if (data.imageReused) {
        setNotice(
          "Today's daily image was already generated; the existing image was reused."
        );
        success("Post generated", "Existing daily image was reused.");
      } else {
        success("Post generated", "Today's post and daily image are ready.");
      }
      if (data.post || res.ok) {
        await loadPosts();
      }
    } catch {
      toastError("Generation failed", "Network error during generation.");
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerate = async (id: string, mode: "caption" | "full") => {
    setRegeneratingId(id);
    try {
      const res = await fetch(`/api/content/${id}/regenerate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (!res.ok) {
        const data = await res.json();
        toastError("Regeneration failed", data.error || "Please try again.");
      } else {
        success("Caption regenerated");
        await loadPosts();
      }
    } catch {
      toastError("Regeneration failed", "Network error. Please try again.");
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingPost) return;
    const tags = editHashtags
      .split(/\s+/)
      .map((tag) => tag.trim())
      .filter(Boolean);

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/content/${editingPost._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitle, caption: editCaption, hashtags: tags }),
      });
      if (!res.ok) {
        toastError("Could not save changes");
        return;
      }
      success("Post updated", "Title, caption, and hashtags saved.");
      setEditingPost(null);
      await loadPosts();
    } catch {
      toastError("Could not save changes", "Network error. Please try again.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/content/${deleteTarget._id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      success("Post deleted", `"${deleteTarget.title}" was removed.`);
      setDeleteTarget(null);
      await loadPosts();
    } catch {
      toastError("Could not delete post", "Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  const handlePublish = async () => {
    if (!publishTarget) return;
    setPublishing(true);
    try {
      const res = await fetch(`/api/content/${publishTarget._id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        toastError("Publishing failed", data.error || "Please try again.");
      } else {
        success("Published to Facebook", `"${publishTarget.title}" is live.`);
        setPublishTarget(null);
        await loadPosts();
      }
    } catch {
      toastError("Publishing failed", "Network error. Please try again.");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <PageHeader
        title="AI Content"
        description="Generate, review, edit, and publish AI-powered technology posts."
        actions={
          <Button onClick={handleGenerate} disabled={generating} size="sm">
            {generating ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            {generating ? "Generating post + image..." : "Generate post"}
          </Button>
        }
      />

      {notice && (
        <div className="flex items-start gap-2 rounded-[10px] border border-brand/20 bg-brand/10 px-3 py-2.5 text-xs leading-relaxed text-brand">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" />
          {notice}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="overflow-hidden rounded-xl bg-surface ring-1 ring-line">
              <div className="skeleton-shimmer aspect-[16/9] w-full" />
              <div className="space-y-3 p-4">
                <div className="skeleton-shimmer h-3 w-24" />
                <div className="skeleton-shimmer h-4 w-3/4" />
                <div className="skeleton-shimmer h-3 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError ? (
        <ErrorState
          message="Could not load AI content"
          description={loadError}
          onRetry={loadPosts}
        />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={FileQuestion}
          title="No posts generated yet"
          description="Generate today's post to create a scheduled entry and its daily image."
          action={
            <Button onClick={handleGenerate} disabled={generating} size="sm">
              {generating ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              Generate post
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {posts.map((post) => {
            const isBusy = regeneratingId === post._id;
            return (
              <Card key={post._id} className="overflow-hidden">
                {post.imageUrl ? (
                  <div className="aspect-[16/9] w-full overflow-hidden bg-canvas ring-1 ring-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={post.imageUrl}
                      alt={post.title}
                      className="size-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                  </div>
                ) : (
                  <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 bg-canvas/50 text-ink-3 ring-1 ring-line">
                    <Sparkles className="size-5 opacity-50" />
                    <span className="text-[11px]">No image generated</span>
                  </div>
                )}
                <CardContent className="flex flex-1 flex-col gap-3 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium uppercase tracking-wide text-ink-3">
                      {post.category}
                    </span>
                    <StatusBadge status={post.status} />
                  </div>
                  <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
                    {post.title}
                  </h3>
                  <p className="line-clamp-3 text-xs leading-relaxed text-ink-3">
                    {post.caption}
                  </p>

                  {(post.hashtags ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {(post.hashtags ?? []).slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-3 ring-1 ring-line"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div
                    className={cn(
                      "mt-auto flex items-center justify-between gap-2 border-t border-line/70 pt-3",
                      isBusy && "opacity-60"
                    )}
                  >
                    <div className="flex items-center gap-0.5">
                      <IconAction
                        label="View details"
                        icon={Eye}
                        onClick={() => setSelectedPost(post)}
                      />
                      <IconAction
                        label="Edit title and caption"
                        icon={Pencil}
                        onClick={() => {
                          setEditingPost(post);
                          setEditTitle(post.title);
                          setEditCaption(post.caption);
                          setEditHashtags((post.hashtags ?? []).join(" "));
                        }}
                      />
                      <IconAction
                        label="Regenerate caption"
                        icon={isBusy ? Loader2 : RefreshCw}
                        spin={isBusy}
                        disabled={isBusy}
                        onClick={() => handleRegenerate(post._id, "caption")}
                      />
                    </div>
                    <div className="flex items-center gap-0.5">
                      {post.status !== "Published" && (
                        <IconAction
                          label="Publish to Facebook"
                          icon={Send}
                          tone="success"
                          onClick={() => setPublishTarget(post)}
                        />
                      )}
                      <IconAction
                        label="Delete post"
                        icon={Trash2}
                        tone="danger"
                        onClick={() => setDeleteTarget(post)}
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* View dialog */}
      <Dialog open={Boolean(selectedPost)} onOpenChange={() => setSelectedPost(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-lg leading-snug">
              {selectedPost?.title}
            </DialogTitle>
          </DialogHeader>
          {selectedPost && (
            <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-xs">
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
                  Image preview
                </p>
                {selectedPost.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={selectedPost.imageUrl}
                    alt={selectedPost.title}
                    className="mx-auto max-h-72 rounded-lg object-contain ring-1 ring-line"
                  />
                ) : (
                  <div className="rounded-lg bg-canvas/60 p-4 text-center text-ink-3 ring-1 ring-line">
                    No image generated
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selectedPost.status} />
                <span className="text-ink-3">{selectedPost.category}</span>
              </div>
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
                  Caption
                </p>
                <div className="whitespace-pre-wrap rounded-lg bg-canvas/60 p-3 leading-relaxed text-ink-2 ring-1 ring-line">
                  {selectedPost.caption}
                </div>
              </div>
              {(selectedPost.hashtags ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(selectedPost.hashtags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-3 ring-1 ring-line"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {selectedPost.imagePrompt && (
                <div className="space-y-1.5">
                  <p className="font-medium text-ink-2">Image prompt</p>
                  <p className="rounded-lg bg-canvas/60 p-3 leading-relaxed text-ink-3 ring-1 ring-line">
                    {selectedPost.imagePrompt}
                  </p>
                </div>
              )}
              {selectedPost.sourceUrls.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-medium text-ink-2">Verified sources</p>
                  <ul className="space-y-1.5">
                    {selectedPost.sourceUrls.map((url) => (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 text-brand hover:underline"
                        >
                          <ExternalLink className="size-3 shrink-0" />
                          <span className="truncate">{url}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={Boolean(editingPost)} onOpenChange={() => setEditingPost(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit post</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="edit-title">Title</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                placeholder="Short, engaging headline"
              />
              <p className="text-[11px] text-ink-3">
                The title is published as a separate headline above the caption.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-caption">Caption</Label>
              <Textarea
                id="edit-caption"
                rows={7}
                value={editCaption}
                onChange={(event) => setEditCaption(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-hashtags">Hashtags (space-separated)</Label>
              <Input
                id="edit-hashtags"
                value={editHashtags}
                onChange={(event) => setEditHashtags(event.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-line/70 pt-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditingPost(null)}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={handleSaveEdit} disabled={savingEdit}>
                {savingEdit && <Loader2 className="animate-spin" />}
                Save changes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete post permanently?"
        description={
          <>
            <span className="block text-ink-2">{deleteTarget?.title}</span>
            This action cannot be undone. Any associated image will be removed
            from storage.
          </>
        }
        confirmLabel="Delete post"
        destructive
        loading={deleting}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={Boolean(publishTarget)}
        onOpenChange={(open) => !open && setPublishTarget(null)}
        title="Publish to Facebook?"
        description={
          <>
            <span className="block text-ink-2">{publishTarget?.title}</span>
            This will publish the post publicly to your connected Facebook Page.
          </>
        }
        confirmLabel="Publish now"
        loading={publishing}
        onConfirm={handlePublish}
      />
    </div>
  );
}

function IconAction({
  label,
  icon: Icon,
  onClick,
  tone = "default",
  spin = false,
  disabled = false,
}: {
  label: string;
  icon: typeof Eye;
  onClick: () => void;
  tone?: "default" | "success" | "danger";
  spin?: boolean;
  disabled?: boolean;
}) {
  const toneClass = {
    default: "text-ink-3 hover:bg-surface-2 hover:text-ink",
    success: "text-ink-3 hover:bg-success/10 hover:text-success",
    danger: "text-ink-3 hover:bg-danger/10 hover:text-danger",
  }[tone];

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={toneClass}
    >
      <Icon className={spin ? "animate-spin" : undefined} />
    </Button>
  );
}
