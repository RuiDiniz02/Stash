"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, Square } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ErrorState, Spinner } from "@/components/ui/misc";
import type { weeklyBriefing } from "@/lib/briefing";

export function BriefingDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (value: boolean) => void }) {
  const [speech, setSpeech] = useState<"idle" | "playing" | "paused">("idle");
  const [supported, setSupported] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const utterances = useRef<SpeechSynthesisUtterance[]>([]);
  useEffect(() => {
    setSupported("speechSynthesis" in window);
    return () => { if ("speechSynthesis" in window) speechSynthesis.cancel(); };
  }, []);
  useEffect(() => {
    if (!open && "speechSynthesis" in window) { speechSynthesis.cancel(); setSpeech("idle"); }
  }, [open]);
  const query = useQuery({
    queryKey: ["weekly-briefing"],
    enabled: open,
    staleTime: 0,
    queryFn: async ({ signal }): Promise<ReturnType<typeof weeklyBriefing>> => {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Lisbon";
      const response = await fetch(`/api/shortcuts/briefing?format=json&timezone=${encodeURIComponent(zone)}`, { signal });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    },
  });

  function play() {
    if (!query.data || !supported) return;
    setSpeechError("");
    if (speech === "paused") { speechSynthesis.resume(); setSpeech("playing"); return; }
    speechSynthesis.cancel();
    const voice = speechSynthesis.getVoices().find((item) => item.lang === "pt-PT") ?? speechSynthesis.getVoices().find((item) => item.lang.startsWith("pt"));
    utterances.current = query.data.text.split(/\n\n/).map((text) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "pt-PT";
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      utterance.onerror = (event) => {
        if (event.error === "canceled" || event.error === "interrupted") return;
        setSpeech("idle");
        setSpeechError("Audio is unavailable on this device. You can read the summary below or listen through Siri.");
      };
      return utterance;
    });
    const last = utterances.current.at(-1);
    if (last) last.onend = () => setSpeech("idle");
    setSpeech("playing");
    utterances.current.forEach((utterance) => speechSynthesis.speak(utterance));
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent aria-describedby="briefing-description" className="max-h-[90dvh]">
      <DialogHeader>
        <DialogTitle>Your week in Stash</DialogTitle>
        <DialogDescription id="briefing-description">A short overview of reminders and saved ideas for the next seven days.</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 overflow-y-auto px-5 pb-6">
        {query.isLoading && <div role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Spinner /> Preparing your summary…</div>}
        {query.error && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
        {query.data && <>
          <div className="sticky top-0 mb-4 flex items-center gap-2 bg-popover py-2">
            <Button disabled={!supported} onClick={() => {
              if (speech === "playing") { speechSynthesis.pause(); setSpeech("paused"); }
              else play();
            }}>{speech === "playing" ? <Pause /> : <Play />}{speech === "playing" ? "Pause" : speech === "paused" ? "Continue" : "Listen"}</Button>
            {speech !== "idle" && <Button variant="ghost" onClick={() => { speechSynthesis.cancel(); setSpeech("idle"); }}><Square /> Stop</Button>}
            <span className="ml-auto text-xs text-muted-foreground">{Math.max(1, Math.ceil(query.data.text.split(/\s+/).length / 150))} min</span>
          </div>
          {speechError && <p role="alert" className="mb-4 text-sm text-muted-foreground">{speechError}</p>}
          <p className="whitespace-pre-wrap text-[15px] leading-7">{query.data.text}</p>
          <p className="mt-5 border-t pt-3 text-xs leading-relaxed text-muted-foreground">Automatic overview of {query.data.noteCount} ideas. Highlights use your pinned, favourite and recent notes.</p>
        </>}
      </div>
    </DialogContent>
  </Dialog>;
}
