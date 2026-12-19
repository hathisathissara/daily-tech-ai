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
  Image as ImageIcon,
  WandSparkles,
  Upload,
  Check,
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
import { notifyGenerationComplete } from "@/lib/generation-events";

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
  aiProvider?: "tokenrouter" | "openrouter";
  aiModel?: string;
  usedFallback?: boolean;
  fallbackFrom?: "tokenrouter" | null;
  createdAt: string;
}

interface ImageAssetItem {
  _id: string;
  kind: "generated" | "edited" | "uploaded";
  status: "completed" | "failed";
  sourceType: "prompt" | "post" | "asset" | "upload";
  postId?: string | null;
  parentAssetId?: string | null;
  prompt?: string;
  modelName: string;
  imageUrl?: string;
  width?: number;
  height?: number;
  createdAt: string;
}

interface ImageUsageState {
  dateKey: string;
  target: number;
  generate: { successCount: number; failedCount: number };
  edit: { successCount: number; failedCount: number };
  total: number;
}

const EDIT_PRESETS = [
  "Replace the background with a clean modern data center at night",
  "Shift the color palette to cyan and deep blue",
  "Make the lighting warmer and more cinematic",
  "Remove distracting objects while keeping the main subject unchanged",
];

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

  const [imageStudioPost, setImageStudioPost] = useState<PostItem | null>(null);
  const [imageAssets, setImageAssets] = useState<ImageAssetItem[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [imageUsage, setImageUsage] = useState<ImageUsageState | null>(null);
  const [imagePrompt, setImagePrompt] = useState("");
  const [imageWidth, setImageWidth] = useState("");
  const [imageHeight, setImageHeight] = useState("");
  const [addHeadline, setAddHeadline] = useState(true);
  const [generatingImage, setGeneratingImage] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");
  const [editSourceId, setEditSourceId] = useState("");
  const [editFile, setEditFile] = useState<File | null>(null);
  const [preserveOriginal, setPreserveOriginal] = useState(true);
  const [editingImage, setEditingImage] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [selectingAssetId, setSelectingAssetId] = useState<string | null>(null);
  const [imageStudioError, setImageStudioError] = useState<string | null>(null);

  const loadAssets = async (postId?: string) => {
    setAssetsLoading(true);
    try {
      const query = new URLSearchParams({ limit: "30" });
      if (postId) query.set("postId", postId);
      const res = await fetch(`/api/images?${query.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load images.");
      setImageAssets(data.assets ?? []);
      setImageUsage(data.usage ?? null);
    } catch (err) {
      setImageStudioError(
        err instanceof Error ? err.message : "Could not load image variants."
      );
    } finally {
      setAssetsLoading(false);
    }
  };

  const openImageStudio = (post: PostItem) => {
    setImageStudioPost(post);
    setImageStudioError(null);
    setImagePrompt(
      post.imagePrompt || `Modern futuristic visualization of ${post.topic}`
    );
    setEditPrompt("");
    setEditSourceId("");
    setEditFile(null);
    setImageWidth("");
    setImageHeight("");
    void loadAssets(post._id);
  };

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
      notifyGenerationComplete();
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
        success(
          mode === "caption" ? "Caption regenerated" : "Post regenerated"
        );
        await loadPosts();
      }
      notifyGenerationComplete();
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

  const validateDimensions = () => {
    const values = [
      { label: "Width", value: imageWidth },
      { label: "Height", value: imageHeight },
    ];
    for (const item of values) {
      if (!item.value) continue;
      const number = Number(item.value);
      if (!Number.isFinite(number) || number < 256 || number > 1920) {
        setImageStudioError(`${item.label} must be between 256 and 1920 pixels.`);
        return false;
      }
    }
    return true;
  };

  const handleGenerateImage = async () => {
    if (!imageStudioPost || !validateDimensions()) return;
    setGeneratingImage(true);
    setImageStudioError(null);
    try {
      const body: Record<string, unknown> = {
        prompt: imagePrompt,
        postId: imageStudioPost._id,
        addHeadline,
      };
      if (imageWidth) body.width = Number(imageWidth);
      if (imageHeight) body.height = Number(imageHeight);

      const res = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image generation failed.");
      if (data.usage) setImageUsage(data.usage);
      success("Image generated", "A new text-free background variant is ready.");
      await Promise.all([loadAssets(imageStudioPost._id), loadPosts()]);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Image generation failed.";
      setImageStudioError(message);
      toastError("Image generation failed", message);
    } finally {
      setGeneratingImage(false);
    }
  };

  const handleEditImage = async () => {
    if (!imageStudioPost || !validateDimensions()) return;
    setEditingImage(true);
    setImageStudioError(null);
    try {
      const form = new FormData();
      form.append("prompt", editPrompt);
      form.append("postId", imageStudioPost._id);
      form.append("preserveOriginal", String(preserveOriginal));
      if (imageWidth) form.append("width", imageWidth);
      if (imageHeight) form.append("height", imageHeight);
      if (editFile) form.append("image", editFile);
      else if (editSourceId) form.append("assetId", editSourceId);
      else if (imageStudioPost.imageUrl) {
        form.append("imageUrl", imageStudioPost.imageUrl);
      }

      const res = await fetch("/api/images/edit", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image editing failed.");
      if (data.usage) setImageUsage(data.usage);
      success("Image edited", "An edited variant was saved without replacing the original.");
      setEditSourceId(data.asset?._id ?? "");
      setEditFile(null);
      await loadAssets(imageStudioPost._id);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Image editing failed.";
      setImageStudioError(message);
      toastError("Image editing failed", message);
    } finally {
      setEditingImage(false);
    }
  };

  const handleUploadAsset = async () => {
    if (!imageStudioPost || !editFile) return;
    setUploadingAsset(true);
    setImageStudioError(null);
    try {
      const form = new FormData();
      form.append("image", editFile);
      form.append("postId", imageStudioPost._id);

      const res = await fetch("/api/images/upload", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Image upload failed.");
      success("Image uploaded", "The image was converted to optimized WebP.");
      setEditSourceId(data.asset?._id ?? "");
      setEditFile(null);
      await loadAssets(imageStudioPost._id);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Image upload failed.";
      setImageStudioError(message);
      toastError("Image upload failed", message);
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleSelectAsset = async (assetId: string) => {
    if (!imageStudioPost) return;
    setSelectingAssetId(assetId);
    setImageStudioError(null);
    try {
      const res = await fetch("/api/images/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetId,
          postId: imageStudioPost._id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not select image.");
      if (data.post) setImageStudioPost(data.post);
      success("Final image selected", "This image will be used for Facebook publishing.");
      await loadPosts();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not select image.";
      setImageStudioError(message);
      toastError("Could not select image", message);
    } finally {
      setSelectingAssetId(null);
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
                  {post.topic && (
                    <p className="truncate text-[11px] text-ink-3" title={post.topic}>
                      Topic: <span className="text-ink-2">{post.topic}</span>
                    </p>
                  )}
                  {post.aiProvider && (
                    <p className="truncate font-mono text-[10px] text-ink-3" title={`${post.aiProvider}/${post.aiModel || ""}`}>
                      AI: <span className="text-ink-2">{post.aiProvider}</span>
                      {post.aiModel ? `/${post.aiModel}` : ""}
                      {post.usedFallback ? (
                        <span className="ml-1 text-warning">(Fallback)</span>
                      ) : null}
                    </p>
                  )}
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
                        label="Image tools"
                        icon={ImageIcon}
                        onClick={() => openImageStudio(post)}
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
                <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2 ring-1 ring-line">
                  {selectedPost.category}
                </span>
                {selectedPost.topic && (
                  <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-ink-3 ring-1 ring-line">
                    Topic: <span className="text-ink-2">{selectedPost.topic}</span>
                  </span>
                )}
                {selectedPost.aiProvider && (
                  <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-ink-2 ring-1 ring-line">
                    {selectedPost.aiProvider}
                    {selectedPost.aiModel ? `/${selectedPost.aiModel}` : ""}
                    {selectedPost.usedFallback ? " (Fallback)" : ""}
                  </span>
                )}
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

      {/* Image studio dialog */}
      <Dialog
        open={Boolean(imageStudioPost)}
        onOpenChange={(open) => !open && setImageStudioPost(null)}
      >
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg leading-snug">
              Image studio · {imageStudioPost?.title}
            </DialogTitle>
          </DialogHeader>

          {imageStudioPost && (
            <div className="space-y-4">
              {imageStudioError && (
                <div className="rounded-lg border border-danger/20 bg-danger/10 p-3 text-xs leading-relaxed text-danger">
                  {imageStudioError}
                </div>
              )}

              {imageUsage && (
                <p className="text-[11px] text-ink-3">
                  Today&apos;s Cloudflare usage:{" "}
                  <span className="font-mono text-ink-2">
                    {imageUsage.total}/{imageUsage.target}
                  </span>{" "}
                  · generated {imageUsage.generate.successCount} · edited{" "}
                  {imageUsage.edit.successCount}
                </p>
              )}

              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0 space-y-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
                      Final image used for publishing
                    </p>
                    {imageStudioPost.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageStudioPost.imageUrl}
                        alt={imageStudioPost.title}
                        className="mx-auto max-h-72 rounded-lg object-contain ring-1 ring-brand/30"
                      />
                    ) : (
                      <div className="flex h-48 items-center justify-center gap-2 rounded-lg border border-dashed border-line bg-canvas/40 text-xs text-ink-3">
                        <ImageIcon className="size-4" />
                        No final image selected
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
                        Image variants
                      </p>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => loadAssets(imageStudioPost._id)}
                        disabled={assetsLoading}
                      >
                        <RefreshCw
                          className={assetsLoading ? "animate-spin" : undefined}
                        />
                        Refresh
                      </Button>
                    </div>

                    {assetsLoading ? (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {Array.from({ length: 6 }).map((_, index) => (
                          <div
                            key={index}
                            className="skeleton-shimmer aspect-[4/5] rounded-lg"
                          />
                        ))}
                      </div>
                    ) : imageAssets.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/40 px-4 py-8 text-center text-xs text-ink-3">
                        No variants yet. Generate or edit an image to see previews
                        here.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {imageAssets.map((asset) => {
                          const isFinal =
                            imageStudioPost.imageUrl === asset.imageUrl;
                          return (
                            <div
                              key={asset._id}
                              className={cn(
                                "overflow-hidden rounded-lg bg-surface ring-1 ring-line",
                                isFinal && "ring-brand/60"
                              )}
                            >
                              <button
                                type="button"
                                title="Use as edit source"
                                onClick={() => setEditSourceId(asset._id)}
                                className={cn(
                                  "relative block w-full",
                                  editSourceId === asset._id &&
                                    "after:absolute after:inset-0 after:ring-2 after:ring-inset after:ring-brand"
                                )}
                              >
                                {asset.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={asset.imageUrl}
                                    alt={asset.prompt || asset.kind}
                                    className="aspect-[4/5] w-full object-cover"
                                  />
                                ) : (
                                  <div className="aspect-[4/5] w-full bg-canvas/40" />
                                )}
                                <span className="absolute left-1.5 top-1.5 rounded bg-canvas/85 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-ink-2">
                                  {asset.kind}
                                </span>
                              </button>
                              <div className="flex items-center justify-between gap-1 p-2">
                                <span className="truncate text-[10px] text-ink-3">
                                  {asset.width && asset.height
                                    ? `${asset.width}×${asset.height}`
                                    : asset.kind}
                                </span>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={
                                    isFinal || selectingAssetId === asset._id
                                  }
                                  onClick={() => handleSelectAsset(asset._id)}
                                >
                                  {selectingAssetId === asset._id ? (
                                    <Loader2 className="animate-spin" />
                                  ) : isFinal ? (
                                    <Check className="text-success" />
                                  ) : (
                                    "Use"
                                  )}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-5 rounded-xl bg-canvas/40 p-4 ring-1 ring-line">
                  <div className="space-y-2">
                    <Label htmlFor="image-size-width">Output size (optional)</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        id="image-size-width"
                        type="number"
                        min={256}
                        max={1920}
                        placeholder="Width"
                        value={imageWidth}
                        onChange={(event) => setImageWidth(event.target.value)}
                        className="h-9 text-xs"
                      />
                      <Input
                        id="image-size-height"
                        type="number"
                        min={256}
                        max={1920}
                        placeholder="Height"
                        value={imageHeight}
                        onChange={(event) => setImageHeight(event.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    <p className="text-[10px] leading-relaxed text-ink-3">
                      Leave blank to use AI Settings. Allowed range: 256–1920 px.
                    </p>
                  </div>

                  <div className="space-y-3 border-t border-line/70 pt-4">
                    <div className="flex items-center gap-2">
                      <WandSparkles className="size-4 text-brand" />
                      <p className="text-xs font-semibold text-ink">
                        Generate a background
                      </p>
                    </div>
                    <Textarea
                      rows={4}
                      value={imagePrompt}
                      onChange={(event) => setImagePrompt(event.target.value)}
                      placeholder="Describe the technology scene to generate"
                      className="text-xs"
                    />
                    <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-3">
                      <input
                        type="checkbox"
                        checked={addHeadline}
                        onChange={(event) => setAddHeadline(event.target.checked)}
                        className="mt-0.5 size-3.5 accent-brand"
                      />
                      Composite the exact post title onto the image
                    </label>
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={handleGenerateImage}
                      disabled={generatingImage || !imagePrompt.trim()}
                    >
                      {generatingImage ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Sparkles className="size-4" />
                      )}
                      {generatingImage ? "Generating..." : "Generate variant"}
                    </Button>
                  </div>

                  <div className="space-y-3 border-t border-line/70 pt-4">
                    <div className="flex items-center gap-2">
                      <Pencil className="size-4 text-brand" />
                      <p className="text-xs font-semibold text-ink">
                        Edit an existing image
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="edit-source">Source image</Label>
                      <select
                        id="edit-source"
                        value={editSourceId}
                        onChange={(event) => {
                          setEditSourceId(event.target.value);
                          setEditFile(null);
                        }}
                        className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                      >
                        <option value="">Current post image</option>
                        {imageAssets.map((asset) => (
                          <option key={asset._id} value={asset._id}>
                            {asset.kind} ·{" "}
                            {new Date(asset.createdAt).toLocaleDateString()}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="edit-upload">Or upload an image</Label>
                      <Input
                        id="edit-upload"
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        onChange={(event) =>
                          setEditFile(event.target.files?.[0] ?? null)
                        }
                        className="h-auto p-1.5 text-[11px]"
                      />
                      {editFile && (
                        <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2 px-2 py-1.5 text-[10px] text-ink-3">
                          <span className="truncate">{editFile.name}</span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditFile(null)}
                          >
                            Clear
                          </Button>
                        </div>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="w-full"
                        disabled={!editFile || uploadingAsset}
                        onClick={handleUploadAsset}
                      >
                        {uploadingAsset ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Upload className="size-4" />
                        )}
                        {uploadingAsset
                          ? "Optimizing upload..."
                          : "Save as WebP asset"}
                      </Button>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="edit-prompt">Edit instruction</Label>
                      <Textarea
                        id="edit-prompt"
                        rows={3}
                        value={editPrompt}
                        onChange={(event) => setEditPrompt(event.target.value)}
                        placeholder="Change the background, colors, lighting, style, or remove an object"
                        className="text-xs"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {EDIT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setEditPrompt(preset)}
                            className="rounded-md bg-surface-2 px-2 py-1 text-[10px] text-ink-3 ring-1 ring-line hover:text-ink"
                          >
                            {preset.split(" ").slice(0, 4).join(" ")}…
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-3">
                      <input
                        type="checkbox"
                        checked={preserveOriginal}
                        onChange={(event) =>
                          setPreserveOriginal(event.target.checked)
                        }
                        className="mt-0.5 size-3.5 accent-brand"
                      />
                      Preserve important original elements and composition
                    </label>

                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={handleEditImage}
                      disabled={editingImage || !editPrompt.trim()}
                    >
                      {editingImage ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Upload className="size-4" />
                      )}
                      {editingImage ? "Editing..." : "Create edited variant"}
                    </Button>
                  </div>
                </div>
              </div>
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
