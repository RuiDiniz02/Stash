"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Headphones, Link2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Label } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { useStash } from "@/components/shell/stash-context";
import { confirm } from "@/components/ui/confirm";
import { errorMessage } from "@/lib/utils";

interface Connection { id: string; label: string; expires_at: string; last_used_at: string | null }

export function VoiceSettings() {
  const { openBriefing } = useStash();
  const qc = useQueryClient();
  const [setup, setSetup] = useState(false);
  const [label, setLabel] = useState("My iPhone");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const query = useQuery({
    queryKey: ["shortcut-connections"],
    queryFn: async () => {
      const { data, error } = await createClient().rpc("list_shortcut_connections");
      if (error) throw error;
      return data as Connection[];
    },
  });

  async function connect() {
    setBusy(true);
    try {
      const { data, error } = await createClient().rpc("create_shortcut_connection", { label: label.trim() });
      if (error) throw error;
      setSecret(data.token);
      await qc.invalidateQueries({ queryKey: ["shortcut-connections"] });
    } catch (error) { toast.error(errorMessage(error, "Couldn't connect Siri")); }
    finally { setBusy(false); }
  }

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success("Copied"); }
    catch { toast.error("Couldn't copy. Select and copy the text instead."); }
  }

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const auth = `Bearer ${secret}`;

  return <section>
    <h2 className="text-[15px] font-semibold tracking-tight">Voice & weekly briefing</h2>
    <p className="mt-0.5 text-sm text-muted-foreground">Save through Siri and listen to what’s coming up.</p>
    <div className="mt-3 space-y-4 rounded-2xl border bg-card p-4 shadow-soft">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={openBriefing}><Headphones /> Listen to my week</Button>
        <Button onClick={() => setSetup(true)}><Link2 /> Connect Siri</Button>
      </div>
      {query.isError && <p role="alert" className="text-xs text-muted-foreground">Siri setup is unavailable. <button className="text-primary" onClick={() => void query.refetch()}>Try again</button></p>}
      {query.data?.map((connection) => <div key={connection.id} className="flex items-center gap-2 border-t pt-3">
        <div className="min-w-0 flex-1 text-sm"><p className="truncate font-medium">{connection.label}</p><p className="text-xs text-muted-foreground">{new Date(connection.expires_at) < new Date() ? "Expired" : `Expires ${new Date(connection.expires_at).toLocaleDateString()}`}</p></div>
        <Button size="icon" variant="ghost" aria-label={`Remove ${connection.label}`} disabled={removing === connection.id} onClick={async () => {
          if (!await confirm({ title: `Remove ${connection.label}?`, description: "Shortcuts using this connection will stop working.", confirmLabel: "Remove", destructive: true })) return;
          setRemoving(connection.id);
          const { error } = await createClient().rpc("revoke_shortcut_connection", { connection_id: connection.id });
          if (error) toast.error(errorMessage(error));
          await qc.invalidateQueries({ queryKey: ["shortcut-connections"] });
          setRemoving(undefined);
        }}><Trash2 className="size-4" /></Button>
      </div>)}
    </div>
    <Dialog open={setup} onOpenChange={(value) => { setSetup(value); if (!value) setSecret(""); }}>
      <DialogContent aria-describedby="siri-description" className="max-h-[90dvh]">
        <DialogHeader>
          <DialogTitle>Connect Siri to Stash</DialogTitle>
          <DialogDescription id="siri-description">Set up two shortcuts in Apple’s Shortcuts app. This connection can save ideas and read your summary.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-6 text-sm leading-relaxed">
          {!secret ? <div className="space-y-3">
            <Label htmlFor="siri-name">Device name</Label>
            <Input id="siri-name" maxLength={60} value={label} onChange={(event) => setLabel(event.target.value)} />
            <p className="text-xs text-muted-foreground">The connection lasts 180 days. You can remove it here at any time.</p>
            <Button disabled={busy || !label.trim()} onClick={() => void connect()}>{busy ? "Connecting…" : "Create private connection"}</Button>
          </div> : <>
            <div className="rounded-xl bg-muted p-3">
              <p className="mb-2 text-xs text-muted-foreground">Copy this authorization value into both shortcuts. It is shown only during setup.</p>
              <div className="flex items-center gap-2"><Input readOnly aria-label="Siri authorization" value={auth} className="font-mono text-xs" /><Button size="icon" variant="ghost" aria-label="Copy authorization" onClick={() => void copy(auth)}><Copy className="size-4" /></Button></div>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">“Guardar no Stash”</h3>
              <ol className="ml-4 list-decimal space-y-2">
                <li>Create a shortcut with this name. Add <strong>Dictate Text</strong> in Portuguese, then <strong>Generate UUID</strong>.</li>
                <li>Add <strong>Get Contents of URL</strong>, choose <strong>POST</strong>, and paste this address.<CopyField value={`${origin}/api/shortcuts/capture`} onCopy={copy} /></li>
                <li>Add a header named <strong>Authorization</strong> with the value copied above.</li>
                <li>Set the request body to <strong>JSON</strong>. Add <strong>text</strong> with the Dictated Text variable, <strong>request_id</strong> with the UUID variable, and <strong>timezone</strong> with <strong>Europe/Lisbon</strong>.</li>
                <li>Add <strong>Speak Text</strong> with the Contents of URL result.</li>
              </ol>
              <p className="rounded-lg bg-primary-soft p-3 text-xs">Say “Siri, Guardar no Stash”, then “Lembrar de enviar o orçamento amanhã às nove”. You can also say “sexta-feira às 14h30” or “daqui a vinte minutos”.</p>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">“Resumo do Stash”</h3>
              <ol className="ml-4 list-decimal space-y-2">
                <li>Create another shortcut. Add <strong>Get Contents of URL</strong> with <strong>GET</strong> and this address.<CopyField value={`${origin}/api/shortcuts/briefing?timezone=Europe%2FLisbon`} onCopy={copy} /></li>
                <li>Add the same <strong>Authorization</strong> header, then <strong>Speak Text</strong> with the result.</li>
              </ol>
              <p className="text-xs text-muted-foreground">Invoke it with “Siri, Resumo do Stash”. It covers pending reminders and highlights from your pinned, favourite and recent notes.</p>
            </div>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  </section>;
}

function CopyField({ value, onCopy }: { value: string; onCopy: (value: string) => Promise<void> }) {
  return <div className="my-2 flex items-center gap-1"><Input aria-label="Shortcut URL" readOnly value={value} className="min-w-0 font-mono text-xs" /><Button size="icon" variant="ghost" aria-label="Copy URL" onClick={() => void onCopy(value)}><Copy className="size-4" /></Button></div>;
}
