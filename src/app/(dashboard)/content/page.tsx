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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PostStatus } from "@/types/dashboard";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PostItem {
  _id: string;
  title: string;
  topic: string;
  caption: string;
  hashtags: string[];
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
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [editingPost, setEditingPost] = useState<PostItem | null>(null);
  const [editCaption, setEditCaption] = useState("");
  const [editHashtags, setEditHashtags] = useState("");

  const loadPosts = async () => {
    setLoading(true);
    const res = await fetch("/api/content");
    if (res.ok) {
      const data = await res.json();
      setPosts(data.posts ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadPosts();
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/content/generate", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          data.imageWarning
            ? `Today's post text was saved, but the daily image is not ready: ${data.imageWarning}`
            : data.error || "Failed to generate post."
        );
      } else if (data.imageReused) {
        setNotice(
          "Today's daily image was already generated; the existing image was reused."
        );
      }
      if (data.post || res.ok) {
        await loadPosts();
      }
    } catch {
      setError("Network error during daily post and image generation.");
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerate = async (id: string, mode: "caption" | "full") => {
    setError(null);
    const res = await fetch(`/api/content/${id}/regenerate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    if (!res.ok) {
      const data = await res.json();
      setError(data.error || "Failed to regenerate.");
    } else {
      loadPosts();
    }
  };

  const handleSaveEdit = async () => {
    if (!editingPost) return;
    const tags = editHashtags
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const res = await fetch(`/api/content/${editingPost._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caption: editCaption, hashtags: tags }),
    });

    if (res.ok) {
      setEditingPost(null);
      loadPosts();
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this post permanently?")) return;
    await fetch(`/api/content/${id}`, { method: "DELETE" });
    loadPosts();
  };

  const handlePublish = async (post: PostItem) => {
    if (
      !confirm(
        `Publish "${post.title}" publicly to your connected Facebook Page?`
      )
    ) {
      return;
    }
    setError(null);
    const res = await fetch(`/api/content/${post._id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to publish to Facebook.");
    } else {
      await loadPosts();
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            AI Content Management
          </h2>
          <p className="text-xs text-zinc-400">
            Generate, review, edit, and manage Gemini AI technology posts
          </p>
        </div>

        <Button
          onClick={handleGenerate}
          disabled={generating}
          className="bg-zinc-100 text-zinc-950 hover:bg-white"
        >
          <Sparkles className="mr-2 h-4 w-4" />
          {generating ? "Generating Post + Daily Image..." : "Generate Post"}
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-400">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-sky-500/20 bg-sky-500/10 p-3 text-xs text-sky-300">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-zinc-400">Loading posts...</p>
      ) : posts.length === 0 ? (
        <Card className="border-zinc-800/80 bg-[#0d0d10]">
          <CardContent className="p-8 text-center">
            <p className="text-sm text-zinc-300">No posts generated yet</p>
            <p className="mt-1 text-xs text-zinc-500">
              Click &quot;Generate Post&quot; to create today&apos;s scheduled post and daily image.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <Card
              key={post._id}
              className="flex flex-col justify-between border-zinc-800/80 bg-[#0d0d10]"
            >
              {post.imageUrl ? (
                <div className="aspect-[4/5] w-full overflow-hidden rounded-t-lg border-b border-zinc-800/80 bg-zinc-950">
                  <img
                    src={post.imageUrl}
                    alt={post.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex aspect-[4/5] w-full items-center justify-center rounded-t-lg border-b border-zinc-800/80 bg-zinc-950 text-xs text-zinc-600">
                  No image generated
                </div>
              )}
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-zinc-400">
                    {post.category}
                  </span>
                  <StatusBadge status={post.status} />
                </div>
                <CardTitle className="line-clamp-2 text-sm font-semibold text-zinc-100">
                  {post.title}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between space-y-4">
                <p className="line-clamp-4 text-xs leading-relaxed text-zinc-400">
                  {post.caption}
                </p>

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {post.hashtags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3">
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-zinc-400 hover:text-zinc-100"
                        title="View Details"
                        onClick={() => setSelectedPost(post)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-zinc-400 hover:text-zinc-100"
                        title="Edit Caption"
                        onClick={() => {
                          setEditingPost(post);
                          setEditCaption(post.caption);
                          setEditHashtags(post.hashtags.join(" "));
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-zinc-400 hover:text-zinc-100"
                        title="Regenerate Caption"
                        onClick={() => handleRegenerate(post._id, "caption")}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                    </div>

                    <div className="flex gap-1">
                      {post.status !== "Published" && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-zinc-400 hover:text-emerald-400"
                          title="Publish to Facebook"
                          onClick={() => handlePublish(post)}
                        >
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-zinc-400 hover:text-red-400"
                        title="Delete Post"
                        onClick={() => handleDelete(post._id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* View Dialog */}
      <Dialog
        open={Boolean(selectedPost)}
        onOpenChange={() => setSelectedPost(null)}
      >
        <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto border-zinc-800 bg-[#0d0d10] text-zinc-100">
          <DialogHeader>
            <DialogTitle className="text-base">
              {selectedPost?.title}
            </DialogTitle>
          </DialogHeader>
          {selectedPost && (
            <div className="space-y-4 text-xs">
              {selectedPost.imageUrl && (
                <img
                  src={selectedPost.imageUrl}
                  alt={selectedPost.title}
                  className="mx-auto max-h-96 rounded-lg border border-zinc-800 object-contain"
                />
              )}
              <div className="whitespace-pre-wrap rounded-lg border border-zinc-800 bg-zinc-950 p-3 leading-relaxed text-zinc-300">
                {selectedPost.caption}
                {"\n\n"}
                {selectedPost.hashtags.join(" ")}
              </div>
              {selectedPost.imagePrompt && (
                <div>
                  <p className="mb-1 font-medium text-zinc-400">Image Prompt</p>
                  <p className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-zinc-400">
                    {selectedPost.imagePrompt}
                  </p>
                </div>
              )}
              {selectedPost.sourceUrls.length > 0 && (
                <div>
                  <p className="mb-1 font-medium text-zinc-400">
                    Verified Sources
                  </p>
                  <ul className="space-y-1">
                    {selectedPost.sourceUrls.map((url) => (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {url}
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

      {/* Edit Dialog */}
      <Dialog
        open={Boolean(editingPost)}
        onOpenChange={() => setEditingPost(null)}
      >
        <DialogContent className="max-w-xl border-zinc-800 bg-[#0d0d10] text-zinc-100">
          <DialogHeader>
            <DialogTitle className="text-base">Edit Post Caption</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">Caption</Label>
              <Textarea
                rows={7}
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                className="border-zinc-800 bg-zinc-950 text-sm text-zinc-100"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">
                Hashtags (space-separated)
              </Label>
              <Input
                value={editHashtags}
                onChange={(e) => setEditHashtags(e.target.value)}
                className="border-zinc-800 bg-zinc-950 text-sm text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setEditingPost(null)}
                className="text-zinc-400"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSaveEdit}
                className="bg-zinc-100 text-zinc-950 hover:bg-white"
              >
                Save Changes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}