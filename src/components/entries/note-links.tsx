"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { LinkPreview } from "@/lib/types";
import { noteLinks } from "@/lib/note-links";
import { LinkCard } from "./link-card";

export function NoteLinks({ url, body, preview, compact, interactive = true, className }: {
  url?: string | null; body?: string | null; preview?: LinkPreview | null; compact?: boolean; interactive?: boolean; className?: string;
}) {
  const primary = noteLinks(url, null)[0];
  return <>{noteLinks(url, body).map((link) => <NoteLink key={link} url={link} preview={link === primary ? preview : undefined} compact={compact} interactive={interactive} className={className} />)}</>;
}

function NoteLink({ url, preview, ...props }: { url: string; preview?: LinkPreview | null; compact?: boolean; interactive?: boolean; className?: string }) {
  const node = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!node.current) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); observer.disconnect(); } }, { rootMargin: "300px" });
    observer.observe(node.current);
    return () => observer.disconnect();
  }, []);
  const query = useQuery({
    queryKey: ["link-preview", url],
    enabled: visible && !preview,
    staleTime: 3600_000,
    retry: false,
    queryFn: async ({ signal }): Promise<LinkPreview> => {
      const response = await fetch(`/api/link-preview?url=${encodeURIComponent(url)}`, { signal });
      if (!response.ok) throw new Error("Preview unavailable");
      return response.json();
    },
  });
  return <div ref={node}><LinkCard url={url} preview={preview ?? query.data ?? (query.error ? { failed: true } : null)} {...props} /></div>;
}
