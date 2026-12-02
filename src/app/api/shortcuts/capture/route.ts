import { z } from "zod";
import { shortcutBearer, shortcutRequest } from "@/lib/shortcut-server";
import { parseVoiceNote, timeZoneOrDefault } from "@/lib/voice";

const schema = z.object({ text: z.string().trim().min(1).max(50000), request_id: z.uuid(), timezone: z.string().max(80).optional(), due_at: z.iso.datetime({ offset: true }).optional() });

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const token = shortcutBearer(request);
    if (!token) return new Response("Liga a Siri ao Stash nas definições antes de guardar uma nota.", { status: 401, headers });
    const body = await request.text();
    if (body.length > 65000) return new Response("A nota é demasiado longa.", { status: 413, headers });
    const input = schema.parse(JSON.parse(body));
    const zone = timeZoneOrDefault(input.timezone);
    const parsed = input.due_at ? { text: input.text, due_at: input.due_at } : parseVoiceNote(input.text, zone);
    const saved = await shortcutRequest(token, "capture", { ...parsed, request_id: input.request_id });
    const at = saved.due_at ? new Intl.DateTimeFormat("pt-PT", { timeZone: zone, dateStyle: "full", timeStyle: "short" }).format(new Date(saved.due_at)) : null;
    return new Response(at ? `Guardei a nota na Inbox e marquei um lembrete para ${at}.` : "Guardei a tua nota na Inbox do Stash.", { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não consegui guardar a nota. Tenta novamente.";
    const unauthorized = /liga[cç][aã]o.*(expir|inv[aá]lid)|sess[aã]o/i.test(message);
    return new Response(error instanceof z.ZodError ? "Envia o texto ditado e um identificador UUID no pedido do Atalho." : message, { status: unauthorized ? 401 : 400, headers });
  }
}
