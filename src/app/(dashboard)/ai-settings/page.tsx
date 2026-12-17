"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/dashboard/StatusBadge";

export default function AISettingsPage() {
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [textModel, setTextModel] = useState("gemini-3.5-flash-lite");
  const [imageModel, setImageModel] = useState("imagen-3.0-generate-002");
  const [writingTone, setWritingTone] = useState("");
  const [captionLength, setCaptionLength] = useState("medium");
  const [hashtagCount, setHashtagCount] = useState(5);
  const [imageStyle, setImageStyle] = useState("");
  const [useWebResearch, setUseWebResearch] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/ai-settings")
      .then((res) => res.json())
      .then((data) => {
        setGeminiConfigured(Boolean(data.geminiConfigured));
        if (data.settings) {
          setTextModel(data.settings.textModel);
          setImageModel(data.settings.imageModel);
          setWritingTone(data.settings.writingTone);
          setCaptionLength(data.settings.captionLength);
          setHashtagCount(data.settings.hashtagCount);
          setImageStyle(data.settings.imageStyle);
          setUseWebResearch(data.settings.useWebResearch);
        }
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    const res = await fetch("/api/ai-settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        textModel,
        imageModel,
        writingTone,
        captionLength,
        hashtagCount: Number(hashtagCount),
        imageStyle,
        useWebResearch,
      }),
    });
    setMessage(
      res.ok ? "AI settings saved successfully." : "Failed to save settings."
    );
    setSaving(false);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="border-zinc-800/80 bg-[#0d0d10]">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base text-zinc-100">
              Gemini AI Configuration
            </CardTitle>
            <p className="mt-1 text-xs text-zinc-400">
              Configure models, research grounding, tone, and image aesthetics
            </p>
          </div>
          <StatusBadge
            status={geminiConfigured ? "Operational" : "Not Configured"}
          />
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">Gemini Text Model</Label>
                <Input
                  value={textModel}
                  onChange={(e) => setTextModel(e.target.value)}
                  className="border-zinc-800 bg-zinc-950 text-zinc-100"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">
                  Gemini / Imagen Image Model
                </Label>
                <Input
                  value={imageModel}
                  onChange={(e) => setImageModel(e.target.value)}
                  className="border-zinc-800 bg-zinc-950 text-zinc-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">Caption Length</Label>
                <Select value={captionLength} onValueChange={setCaptionLength}>
                  <SelectTrigger className="border-zinc-800 bg-zinc-950 text-zinc-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-zinc-800 bg-[#0d0d10] text-zinc-200">
                    <SelectItem value="short">Short (60–110 words)</SelectItem>
                    <SelectItem value="medium">Medium (110–170 words)</SelectItem>
                    <SelectItem value="long">Long (180–260 words)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">Hashtag Count</Label>
                <Input
                  type="number"
                  min={1}
                  max={15}
                  value={hashtagCount}
                  onChange={(e) => setHashtagCount(Number(e.target.value))}
                  className="border-zinc-800 bg-zinc-950 text-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">Writing Tone</Label>
              <Input
                value={writingTone}
                onChange={(e) => setWritingTone(e.target.value)}
                className="border-zinc-800 bg-zinc-950 text-zinc-100"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">
                Image Style Directive
              </Label>
              <Textarea
                rows={3}
                value={imageStyle}
                onChange={(e) => setImageStyle(e.target.value)}
                className="border-zinc-800 bg-zinc-950 text-zinc-100"
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/60 p-3.5">
              <div>
                <p className="text-xs font-medium text-zinc-200">
                  Google Search Web Research
                </p>
                <p className="text-[11px] text-zinc-500">
                  Ground posts in live verified web sources with automatic evergreen fallback
                </p>
              </div>
              <Switch
                checked={useWebResearch}
                onCheckedChange={setUseWebResearch}
              />
            </div>

            {message && (
              <p className="text-xs text-zinc-300">{message}</p>
            )}

            <Button
              type="submit"
              disabled={saving}
              className="bg-zinc-100 text-zinc-950 hover:bg-white"
            >
              <Save className="mr-2 h-4 w-4" />
              {saving ? "Saving..." : "Save Configuration"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}