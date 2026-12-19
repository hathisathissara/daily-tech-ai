"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { useToast } from "@/components/ui/toast";
import { notifyGenerationComplete } from "@/lib/generation-events";

type Run = {
  id: string; occurrenceDateKey: string; scheduledPublishAt: string; generationStatus: string; publishStatus: string;
  postId: string | null; post: { id:string; title:string; caption:string; imageUrl:string; status:string; facebookPermalink:string; hashtags:string[] } | null;
  generationError?: string; publishError?: string;
};
type Item = { _id:string; name:string; month:number; day:number; enabled:boolean; repeatsYearly:boolean; customInstructions:string; upcomingRun: Run | null; };

const monthNames = ["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export default function SpecialDatesPage() {
  const { success, error: toastError } = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [upcoming, setUpcoming] = useState<Run[]>([]);
  const [stats, setStats] = useState({ total:0, upcoming:0, generated:0, published:0, failed:0 });
  const [timezone, setTimezone] = useState("Asia/Colombo");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyRunId, setBusyRunId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Run | null>(null);
  const [name, setName] = useState(""); const [month, setMonth] = useState(12); const [day, setDay] = useState(25);
  const [enabled, setEnabled] = useState(true); const [repeatsYearly, setRepeatsYearly] = useState(true); const [customInstructions, setCustomInstructions] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/special-dates", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to load");
    setItems(data.items || []); setUpcoming(data.upcoming || []); setStats(data.stats || { total:0,upcoming:0,generated:0,published:0,failed:0 }); setTimezone(data.timezone || "Asia/Colombo");
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await load();
      } catch (e) {
        if (active) toastError("Could not load special dates", e instanceof Error ? e.message : "Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [load, toastError]);

  const openNew = () => { setEditing(null); setName(""); setMonth(12); setDay(25); setEnabled(true); setRepeatsYearly(true); setCustomInstructions(""); setFormOpen(true); };
  const openEdit = (it: Item) => { setEditing(it); setName(it.name); setMonth(it.month); setDay(it.day); setEnabled(it.enabled); setRepeatsYearly(it.repeatsYearly); setCustomInstructions(it.customInstructions || ""); setFormOpen(true); };

  const save = async () => {
    setSaving(true);
    try {
      const payload = { name, month: Number(month), day: Number(day), enabled, repeatsYearly, customInstructions };
      const res = await fetch(editing ? `/api/special-dates/${editing._id}` : "/api/special-dates", { method: editing ? "PATCH" : "POST", headers: { "Content-Type":"application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      success(editing ? "Special date updated" : "Special date created");
      setFormOpen(false); await load();
    } catch (e) { toastError("Save failed", e instanceof Error ? e.message : "Please try again."); }
    finally { setSaving(false); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this special date? Historical posts are kept, but pending runs will be skipped.")) return;
    const res = await fetch(`/api/special-dates/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) { toastError("Delete failed", data.error || "Please try again."); return; }
    success("Special date deleted"); await load();
  };

  const toggleEnabled = async (it: Item) => {
    const res = await fetch(`/api/special-dates/${it._id}`, { method:"PATCH", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ enabled: !it.enabled }) });
    if (!res.ok) { toastError("Update failed"); return; }
    await load();
  };

  const runAction = async (runId: string, action: "generate"|"publish") => {
    setBusyRunId(runId + action);
    try {
      const res = await fetch(`/api/special-dates/${runId}/${action}?force=1`, { method: "POST" });
      const data = await res.json();
      if (action === "generate") notifyGenerationComplete();
      if (!res.ok) throw new Error(data.error || "Action failed");
      success(action === "generate" ? "Special date post generated" : "Special date post published", data.skipped ? data.reason : undefined);
      await load();
    } catch (e) { toastError("Action failed", e instanceof Error ? e.message : "Please try again."); }
    finally { setBusyRunId(null); }
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <PageHeader title="Special Dates" description={`Manage occasion-based auto posts. Scheduled publish time: 12:00 AM (${timezone}).`} actions={<Button onClick={openNew}><Plus className="size-4"/>Add special date</Button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[ ["Total special dates", stats.total], ["Upcoming", stats.upcoming], ["Generated posts", stats.generated], ["Published posts", stats.published], ["Failed posts", stats.failed] ].map(([label, value]) => (
          <Card key={String(label)}><CardContent className="pt-5"><p className="text-[11px] uppercase tracking-wide text-ink-3">{label}</p><p className="mt-2 text-2xl font-semibold text-ink">{value as number}</p></CardContent></Card>
        ))}
      </div>

      <Card>
        <CardHeader className="border-b border-line/70 pb-3 flex-row items-center justify-between"><CardTitle>Special dates</CardTitle><Button variant="outline" size="sm" onClick={() => { setLoading(true); void load().catch((e)=>toastError("Could not load special dates", e instanceof Error ? e.message : "Please try again.")).finally(()=>setLoading(false)); }}><RefreshCw className="size-4"/>Refresh</Button></CardHeader>
        <CardContent className="pt-4">
          {loading ? <p className="text-sm text-ink-3">Loading...</p> : items.length === 0 ? <p className="text-sm text-ink-3">No special dates yet. Add one to start automatic occasion posts.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-ink-3 text-xs"><tr className="border-b border-line/70"><th className="py-2 pr-3">Occasion</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Enabled</th><th className="py-2 pr-3">Next scheduled publish</th><th className="py-2 pr-3">Generation</th><th className="py-2 pr-3">Publish</th><th className="py-2">Actions</th></tr></thead>
                <tbody>
                  {items.map((it) => {
                    const run = it.upcomingRun;
                    return (
                      <tr key={it._id} className="border-b border-line/40 align-top">
                        <td className="py-3 pr-3"><div className="font-medium text-ink">{it.name}</div><div className="text-[11px] text-ink-3">{it.repeatsYearly ? "Repeats yearly" : "One-time"}</div>{it.customInstructions ? <div className="mt-1 text-[11px] text-ink-3 line-clamp-2">Instruction: {it.customInstructions}</div> : null}</td>
                        <td className="py-3 pr-3 text-ink-2">{monthNames[it.month]} {it.day}</td>
                        <td className="py-3 pr-3"><Switch checked={it.enabled} onCheckedChange={() => void toggleEnabled(it)} /></td>
                        <td className="py-3 pr-3 text-xs text-ink-2">{run ? <>{new Date(run.scheduledPublishAt).toLocaleString()}<div className="text-[11px] text-ink-3">({run.occurrenceDateKey} 00:00 {timezone})</div></> : <span className="text-ink-3">No upcoming run</span>}</td>
                        <td className="py-3 pr-3"><div className="text-xs capitalize text-ink-2">{run?.generationStatus || "-"}</div>{run?.generationError ? <div className="max-w-[220px] truncate text-[11px] text-danger" title={run.generationError}>{run.generationError}</div> : null}</td>
                        <td className="py-3 pr-3"><div className="text-xs capitalize text-ink-2">{run?.publishStatus || "-"}</div>{run?.publishError ? <div className="max-w-[220px] truncate text-[11px] text-danger" title={run.publishError}>{run.publishError}</div> : null}</td>
                        <td className="py-3">
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" onClick={() => openEdit(it)}><Pencil className="size-3.5"/>Edit</Button>
                            <Button size="sm" variant="outline" disabled={!run || busyRunId === run.id+"generate"} onClick={() => run && void runAction(run.id, "generate")}><Sparkles className="size-3.5"/>Generate</Button>
                            <Button size="sm" variant="outline" disabled={!run || busyRunId === run.id+"publish" || !run.postId} onClick={() => run && void runAction(run.id, "publish")}><Send className="size-3.5"/>Publish test</Button>
                            <Button size="sm" variant="ghost" disabled={!run?.post} onClick={() => run && setPreview(run)}>Preview</Button>
                            <Button size="sm" variant="ghost" className="text-danger" onClick={() => void remove(it._id)}><Trash2 className="size-3.5"/>Delete</Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-line/70 pb-3"><CardTitle>Upcoming special-date runs</CardTitle></CardHeader>
        <CardContent className="pt-4 space-y-3">
          {upcoming.length === 0 ? <p className="text-sm text-ink-3">No upcoming runs.</p> : upcoming.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg ring-1 ring-line p-3">
              <div>
                <p className="text-sm text-ink">{r.occurrenceDateKey} — publish at {new Date(r.scheduledPublishAt).toLocaleString()}</p>
                <p className="text-[11px] text-ink-3">Generation: {r.generationStatus} | Publish: {r.publishStatus}</p>
              </div>
              <div className="flex items-center gap-2">
                {r.post?.status && <StatusBadge status={r.post.status as "Scheduled" | "Published" | "Failed" | "Draft"} />}
                {r.post && <Button size="sm" variant="outline" onClick={() => setPreview(r)}>Preview</Button>}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{editing ? "Edit special date" : "Add special date"}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="sd-name">Occasion name</Label><Input id="sd-name" value={name} onChange={(e)=>setName(e.target.value)} placeholder="Christmas" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label htmlFor="sd-month">Month (1-12)</Label><Input id="sd-month" type="number" min={1} max={12} value={month} onChange={(e)=>setMonth(Number(e.target.value))} /></div>
              <div className="space-y-2"><Label htmlFor="sd-day">Day (1-31)</Label><Input id="sd-day" type="number" min={1} max={31} value={day} onChange={(e)=>setDay(Number(e.target.value))} /></div>
            </div>
            <div className="flex items-center justify-between rounded-lg ring-1 ring-line p-3"><div><p className="text-sm text-ink">Enabled</p><p className="text-[11px] text-ink-3">Disabled dates are not generated or published.</p></div><Switch checked={enabled} onCheckedChange={setEnabled} /></div>
            <div className="flex items-center justify-between rounded-lg ring-1 ring-line p-3"><div><p className="text-sm text-ink">Repeat every year</p><p className="text-[11px] text-ink-3">Automatically schedule this date for future years.</p></div><Switch checked={repeatsYearly} onCheckedChange={setRepeatsYearly} /></div>
            <div className="space-y-2"><Label htmlFor="sd-inst">Custom AI instructions (optional)</Label><Textarea id="sd-inst" rows={4} value={customInstructions} onChange={(e)=>setCustomInstructions(e.target.value)} placeholder="e.g. Focus on AI safety tips for holiday shopping scams." /></div>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={()=>setFormOpen(false)}>Cancel</Button><Button onClick={() => void save()} disabled={saving || !name.trim()}>{saving ? "Saving..." : "Save"}</Button></div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(preview)} onOpenChange={(o)=>!o && setPreview(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Special date post preview</DialogTitle></DialogHeader>
          {preview?.post ? (
            <div className="space-y-3">
              <p className="text-xs text-ink-3">Scheduled: {new Date(preview.scheduledPublishAt).toLocaleString()} ({timezone})</p>
              {preview.post.imageUrl ? <Image src={preview.post.imageUrl} alt={preview.post.title} width={720} height={900} className="max-h-72 w-auto rounded-lg ring-1 ring-line object-contain" unoptimized /> : <div className="rounded-lg bg-surface-2 p-6 text-sm text-ink-3 ring-1 ring-line">No image generated yet.</div>}
              <h3 className="text-base font-semibold text-ink">{preview.post.title}</h3>
              <div className="whitespace-pre-wrap rounded-lg bg-canvas/60 p-3 text-sm text-ink-2 ring-1 ring-line">{preview.post.caption}</div>
              <div className="flex flex-wrap gap-1.5">{(preview.post.hashtags||[]).map(t => <span key={t} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-3 ring-1 ring-line">{t}</span>)}</div>
              {preview.post.facebookPermalink ? <a className="text-xs text-brand underline" href={preview.post.facebookPermalink} target="_blank" rel="noreferrer">Open Facebook post</a> : null}
            </div>
          ) : <p className="text-sm text-ink-3">No generated post yet.</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
